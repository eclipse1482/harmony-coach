"""The home server for Harmony Coach. It serves the app, keeps the chord charts of every device
in one database, and gets the new version when GitHub's main branch changes.

Usage: python3 server/server.py <address> <port> <data folder>
       python3 server/server.py forget-password <data folder>
       python3 server/server.py unban <data folder>

It needs only Python itself. The data folder holds the charts and the password, so it must be
outside this repository, which is public. Anyone who can reach the server can open the app, but
the charts need the password, typed once on each device. The password is chosen in the app, at
the server's own home address. Forgetting it also signs every device out, and deletes no charts.
"""
import datetime, functools, hashlib, hmac, http.server, ipaddress, json, math, os, re, secrets, sqlite3, subprocess, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
# The only things in this repository that are part of the app.
SERVED = {"", "index.html", "harmony-coach.html", "css", "js", "new", "vendor"}
CHECK_SECONDS = 60
KEEP_BACKUPS = 14
MAX_SYNC = 4 * 1024 * 1024
# So nobody who signs in can fill the disk. Each daily backup is a full copy of the charts.
MOST_CHARTS = 3000
MOST_TEXT = 50 * 1024 * 1024
LONGEST_CHART = 100_000
RECORD_COST = 200  # about what a record takes besides its text, so deleted ones count too
MOST_RECORDS = 20_000  # deleted ones too
AT_ONCE = 4  # big requests held in memory
SHORTEST_PASSWORD = 8
COOKIE = "harmony-coach"
SIGNED_IN_DAYS = 180  # since the device last used the charts
# Wrong passwords. Only signing in is ever stopped, so devices that are signed in keep working.
TRIES, TRIES_SECONDS = 5, 900  # from one address
TRIES_IN_ALL, TRIES_IN_ALL_SECONDS = 20, 3600  # from everywhere outside, and separately from home
TRIES_BEFORE_BAN, BAN_DAYS = 15, 30  # within a day

ID = re.compile(r"[0-9a-f]{32}")
KEY = re.compile(r"[A-G][#b]?m?")


def text(value, longest):
    return isinstance(value, str) and len(value) <= longest


def is_chart(d):
    return (isinstance(d, dict) and text(d.get("title"), 200) and text(d.get("text"), LONGEST_CHART)
            and all(isinstance(d.get(k), str) and KEY.fullmatch(d[k]) for k in ("key", "to"))
            and set(d) == {"title", "text", "key", "to"})


def is_change(c):
    at = c.get("changedAt") if isinstance(c, dict) else None
    return (isinstance(at, (int, float)) and not isinstance(at, bool) and math.isfinite(at) and at >= 0
            and isinstance(c.get("id"), str) and ID.fullmatch(c["id"]) is not None
            and (c.get("deleted") is True or is_chart(c.get("data"))))


def scramble(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=2**26)


class Visitor:
    """Where a request comes from. `name` is what wrong passwords are counted by."""

    def __init__(self, sender, forwarded=None, at_home=False):
        self.at_home = at_home
        # A reverse proxy adds the address that it saw last. Earlier ones can be made up.
        seen = sender if forwarded is None else forwarded.split(",")[-1].strip()
        try:
            address = ipaddress.ip_address(seen)
            address = getattr(address, "ipv4_mapped", None) or address
            # One home or phone has a whole /64 of IPv6 addresses to pick from.
            self.name = str(ipaddress.ip_network((address, 64), strict=False) if address.version == 6 else address)
            # Never a home address: that may be the router or the reverse proxy, with everybody behind it.
            self.can_be_banned = address.is_global
        except ValueError:
            self.name, self.can_be_banned = "an unknown address", False
        if forwarded is not None:
            # A device at home could make up the address, so what it does never counts for the reverse proxy's visitors.
            self.name += f" through {sender}"


class Door:
    """The password, the devices that have signed in with it, and wrong passwords."""

    def __init__(self, folder):
        self.lock = threading.Lock()
        self.log_file = Path(folder) / "sign-ins.log"
        # A file of its own, so backups of the charts hold nothing to sign in with.
        self.db = sqlite3.connect(Path(folder) / "sign-in.sqlite", check_same_thread=False)
        with self.db:
            self.db.execute("CREATE TABLE IF NOT EXISTS password (salt BLOB NOT NULL, hash BLOB NOT NULL)")
            self.db.execute("CREATE TABLE IF NOT EXISTS devices (token_hash TEXT PRIMARY KEY, used_at INTEGER NOT NULL)")
            self.db.execute("CREATE TABLE IF NOT EXISTS wrong (at REAL NOT NULL, visitor TEXT NOT NULL, at_home INTEGER NOT NULL)")
            self.db.execute("CREATE TABLE IF NOT EXISTS bans (visitor TEXT PRIMARY KEY, until REAL NOT NULL)")

    def log(self, what):
        """Never the password that was typed: a wrong one is often nearly right."""
        with open(self.log_file, "a") as file:
            file.write(f"{datetime.datetime.now():%Y-%m-%d %H:%M:%S} {what}\n")

    def has_password(self):
        with self.lock:
            return self.db.execute("SELECT 1 FROM password").fetchone() is not None

    def choose(self, password):
        """Set the first password. Returns False when there is one already."""
        salt = secrets.token_bytes(16)
        with self.lock, self.db:
            if self.db.execute("SELECT 1 FROM password").fetchone():
                return False
            self.db.execute("INSERT INTO password VALUES (?, ?)", (salt, scramble(password, salt)))
            return True

    def forget(self):
        with self.lock, self.db:
            self.db.execute("DELETE FROM password")
            self.db.execute("DELETE FROM devices")
            self.db.execute("DELETE FROM wrong")
            self.db.execute("DELETE FROM bans")
            self.log("the password was removed")

    def unban(self):
        with self.lock, self.db:
            self.db.execute("DELETE FROM wrong")
            self.db.execute("DELETE FROM bans")
            self.log("all bans were lifted")

    def check(self, password, visitor):
        """What is wrong, or None when the password is right. Devices already signed in aren't affected."""
        with self.lock, self.db:  # one at a time, because each check is slow on purpose
            now = time.time()
            self.db.execute("DELETE FROM wrong WHERE at < ?", (now - 86400,))
            self.db.execute("DELETE FROM bans WHERE until < ?", (now,))
            count = lambda seconds, which, value: self.db.execute(f"SELECT COUNT(*) FROM wrong WHERE at > ? AND {which}=?", (now - seconds, value)).fetchone()[0]
            if self.db.execute("SELECT 1 FROM bans WHERE visitor=?", (visitor.name,)).fetchone():
                return "banned"
            if count(TRIES_SECONDS, "visitor", visitor.name) >= TRIES:
                return "wait"
            if count(TRIES_IN_ALL_SECONDS, "at_home", visitor.at_home) >= TRIES_IN_ALL:
                return "busy"
            row = self.db.execute("SELECT salt, hash FROM password").fetchone()
            if row and hmac.compare_digest(scramble(password, row[0]), row[1]):
                self.log(f"signed in from {visitor.name}")
                return None
            self.db.execute("INSERT INTO wrong VALUES (?, ?, ?)", (now, visitor.name, visitor.at_home))
            self.log(f"WRONG PASSWORD from {visitor.name}")
            if visitor.can_be_banned and count(86400, "visitor", visitor.name) >= TRIES_BEFORE_BAN:
                self.db.execute("INSERT INTO bans VALUES (?, ?)", (visitor.name, now + BAN_DAYS * 86400))
                self.log(f"BANNED for {BAN_DAYS} days: {visitor.name}")
            return "wrong"

    def let_in(self):
        token = secrets.token_urlsafe(32)
        with self.lock, self.db:
            self.db.execute("INSERT INTO devices VALUES (?, ?)", (self.hash(token), int(time.time())))
        return token

    def knows(self, token):
        now = int(time.time())
        with self.lock:
            row = self.db.execute("SELECT used_at FROM devices WHERE token_hash=?", (self.hash(token),)).fetchone()
            if not row or now - row[0] > SIGNED_IN_DAYS * 86400:
                return False
            if now - row[0] > 3600:
                with self.db:
                    self.db.execute("UPDATE devices SET used_at=? WHERE token_hash=?", (now, self.hash(token)))
            return True

    @staticmethod
    def hash(token):
        return hashlib.sha256(token.encode()).hexdigest()


class Charts:
    """Every chart has the time it was changed, and the newest change wins. Each change also gets the
    next number (seq), so a device can ask for everything after the last number it saw."""

    def __init__(self, folder):
        self.folder = Path(folder)
        self.folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.lock = threading.Lock()
        self.busy = threading.BoundedSemaphore(AT_ONCE)
        self.db = sqlite3.connect(self.folder / "charts.sqlite", check_same_thread=False)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=FULL")
        with self.db:
            self.db.execute("CREATE TABLE IF NOT EXISTS charts (id TEXT PRIMARY KEY, changed_at INTEGER NOT NULL, data TEXT, seq INTEGER NOT NULL UNIQUE)")
            self.db.execute("CREATE TABLE IF NOT EXISTS library (id TEXT NOT NULL)")
            if not self.db.execute("SELECT id FROM library").fetchone():
                self.db.execute("INSERT INTO library VALUES (?)", (secrets.token_hex(16),))
        self.library = self.db.execute("SELECT id FROM library").fetchone()[0]

    def sync(self, library, since, changes):
        """Take a device's changes and give back what it hasn't seen."""
        if library != self.library:
            since = 0  # A new device, or one that knew another database.
        refused, saved, lost = [], set(), set()
        now = int(time.time() * 1000)
        with self.lock, self.db:
            size, records, charts = self.db.execute("SELECT COALESCE(SUM(COALESCE(LENGTH(data), 0) + ?), 0), COUNT(*), COUNT(data) FROM charts", (RECORD_COST,)).fetchone()
            for change in changes:
                if not is_change(change):
                    refused.append({"id": change.get("id") if isinstance(change, dict) else None})
                    continue
                id = change["id"]
                packed = None if change.get("deleted") else json.dumps(change["data"])
                # A device whose clock runs ahead must not win forever.
                changed_at = min(int(change["changedAt"]), now)
                old = self.db.execute("SELECT changed_at, data FROM charts WHERE id=?", (id,)).fetchone()
                if old and old[0] > changed_at:
                    lost.add(id)
                    continue
                bigger = len(packed or "") - len(old[1] or "") if old else len(packed or "") + RECORD_COST
                one_more = packed is not None and not (old and old[1])
                # Deleting a chart always works.
                if (bigger > 0 and size + bigger > MOST_TEXT) or (one_more and charts >= MOST_CHARTS) or (not old and records >= MOST_RECORDS):
                    refused.append({"id": id, "full": True})
                    continue
                self.db.execute("INSERT OR REPLACE INTO charts VALUES (?, ?, ?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM charts))", (id, changed_at, packed))
                size += bigger
                records += not old
                charts += (packed is not None) - bool(old and old[1])
                saved.add(id)
                lost.discard(id)
            seq = self.db.execute("SELECT COALESCE(MAX(seq), 0) FROM charts").fetchone()[0]
            rows = self.db.execute("SELECT id, changed_at, data FROM charts WHERE seq > ? ORDER BY seq", (since,)).fetchall()
            have = {row[0] for row in rows}
            for id in lost - have:
                rows += self.db.execute("SELECT id, changed_at, data FROM charts WHERE id=?", (id,)).fetchall()
        records = [{"id": id, "changedAt": at, "data": json.loads(data) if data else None} for id, at, data in rows if id not in saved]
        return {"library": self.library, "seq": seq, "records": records, "refused": refused}

    def back_up(self):
        """One copy a day. The README says how to go back to one."""
        folder = self.folder / "backups"
        folder.mkdir(exist_ok=True, mode=0o700)
        copy = folder / f"charts-{datetime.date.today()}.sqlite"
        if copy.exists():
            return
        part = copy.with_suffix(".part")
        part.unlink(missing_ok=True)
        # Its own connection, so a long copy never holds up a device.
        source, target = sqlite3.connect(self.folder / "charts.sqlite"), sqlite3.connect(part)
        try:
            source.backup(target)
            # A new id tells every device to send its charts again, in case it has some the copy lacks.
            with target:
                target.execute("UPDATE library SET id=?", (secrets.token_hex(16),))
        finally:
            source.close()
            target.close()
        part.rename(copy)
        for old in sorted(folder.glob("charts-*.sqlite"))[:-KEEP_BACKUPS]:
            old.unlink()


def update_forever():
    """Get new versions of the app from GitHub. Nothing is ever pushed from here."""
    last_error = None
    while True:
        try:
            r = subprocess.run(("git", "pull", "--ff-only", "--quiet", "origin", "main"), cwd=REPO, capture_output=True, text=True, timeout=600)
            error = r.stderr.strip()[-800:] if r.returncode else None
        except Exception as e:
            error = str(e)
        if error and error != last_error:
            print("update failed, keeping the current version:", error, flush=True)
        last_error = error
        time.sleep(CHECK_SECONDS)


def back_up_forever(charts):
    while True:
        try:
            charts.back_up()
        except Exception as e:
            print("backup failed:", e, flush=True)
        time.sleep(3600)


def at_home(address):
    try:
        return ipaddress.ip_address(address.strip()).is_private
    except ValueError:
        return False


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".woff2": "font/woff2"}
    timeout = 60

    def __init__(self, *args, charts, door, **kwargs):
        self.charts, self.door = charts, door
        super().__init__(*args, **kwargs)

    def is_direct(self):
        """Opened at this computer's own home address, not through a reverse proxy or a web address."""
        host = self.headers.get("Host", "").rsplit(":", 1)[0]
        return (at_home(self.client_address[0]) and at_home(host)
                and not any(h in self.headers for h in ("X-Forwarded-For", "X-Real-IP", "Forwarded")))

    def visitor(self):
        return Visitor(self.client_address[0], self.headers.get("X-Forwarded-For"), self.is_direct())

    def token(self):
        for part in self.headers.get("Cookie", "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == COOKIE:
                return value
        return ""

    def signed_in(self):
        if self.door.knows(self.token()):
            return True
        # Only someone at home may choose the first password.
        self.reply({"choose": self.is_direct() and not self.door.has_password()}, 401)
        return False

    def remember(self, token):
        secure = "; Secure" if self.headers.get("Origin", "").startswith("https://") else ""
        return {"Set-Cookie": f"{COOKIE}={token}; Path=/; Max-Age={SIGNED_IN_DAYS * 86400}; HttpOnly; SameSite=Strict{secure}"}

    def api(self):
        return self.path.split("?")[0].removeprefix("/api/") if self.path.startswith("/api/") else None

    def body(self, most):
        """The request's body, or None after answering that it can't be used."""
        # Another website can't send this header, so it can't change the charts.
        if self.headers.get("X-Harmony-Coach") != "1":
            self.send_error(403)
            return None
        length = self.headers.get("Content-Length", "")
        if not length.isdigit():
            self.send_error(411)
        elif int(length) > most:
            self.send_error(413)
        else:
            data = self.rfile.read(int(length))
            if len(data) == int(length):
                return data
            self.close_connection = True
        return None

    def ask(self, most):
        """The JSON object in the request's body, or None after answering that it can't be used."""
        data = self.body(most)
        if data is None:
            return None
        try:
            ask = json.loads(data)
        except ValueError:
            ask = None
        if not isinstance(ask, dict):
            self.send_error(400)
            return None
        return ask

    def reply(self, data, status=200, headers={}):
        self.send(json.dumps(data).encode(), "application/json", status, headers)

    def send(self, data, type, status=200, headers={}):
        self.send_response(status)
        for name, value in {"Content-Type": type, "Content-Length": str(len(data)), **headers}.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def is_part_of_the_app(self):
        """The rest of the folder, such as .git, stays private."""
        parts = Path(self.translate_path(self.path)).relative_to(self.directory).parts
        return (parts[0] if parts else "") in SERVED and not any(part.startswith(".") for part in parts)

    def do_GET(self):
        api = self.api()
        if api == "health":
            self.reply({"ok": True})
        elif api is None and self.is_part_of_the_app():
            super().do_GET()
        else:
            self.send_error(404)

    def do_HEAD(self):
        if self.api() is None and self.is_part_of_the_app():
            super().do_HEAD()
        else:
            self.send_error(404)

    def do_POST(self):
        api = self.api()
        if api == "sync":
            self.sync()
        elif api in ("sign-in", "choose-password"):
            self.sign_in(api == "choose-password")
        else:
            self.send_error(404)

    def sync(self):
        if not self.signed_in():
            return
        with self.charts.busy:
            ask = self.ask(MAX_SYNC)
            if ask is None:
                return
            since, changes = ask.get("since", 0), ask.get("changes", [])
            if not isinstance(since, int) or isinstance(since, bool) or not 0 <= since < 2**63 or not isinstance(changes, list):
                return self.send_error(400)
            answer = self.charts.sync(ask.get("library"), since, changes)
        self.reply(answer, headers=self.remember(self.token()))

    def sign_in(self, choosing):
        # Away from home, the password must never travel over plain http.
        if not self.is_direct() and not self.headers.get("Origin", "").startswith("https://"):
            return self.reply({"problem": "secure"}, 403)
        ask = self.ask(4096)
        if ask is None:
            return
        password = ask.get("password")
        if not isinstance(password, str) or len(password) > 200:
            return self.send_error(400)
        if choosing:
            if not self.is_direct():
                return self.reply({"problem": "home"}, 403)
            if len(password) < SHORTEST_PASSWORD:
                return self.reply({"problem": "short"}, 400)
            if not self.door.choose(password):
                return self.reply({"problem": "chosen"}, 409)
        else:
            problem = self.door.check(password, self.visitor())
            if problem:
                return self.reply({"problem": problem}, 403 if problem in ("wrong", "banned") else 429)
        self.reply({}, headers=self.remember(self.door.let_in()))

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # a refresh always gets the newest version
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)

    def log_request(self, code="-", size="-"):
        pass  # only errors are worth keeping


def make_server(address, port, charts, door, site=REPO):
    return http.server.ThreadingHTTPServer((address, port), functools.partial(Handler, directory=str(site), charts=charts, door=door))


if __name__ == "__main__":
    os.umask(0o077)
    folder = Path(sys.argv[-1]).resolve()
    if folder == REPO or REPO in folder.parents:
        sys.exit("Keep the data folder outside this repository, so the charts never end up on GitHub.")
    if sys.argv[1] == "forget-password":
        Door(folder).forget()
        print("The password is gone. Open the app at the server's home address to choose a new one.")
        sys.exit()
    if sys.argv[1] == "unban":
        Door(folder).unban()
        print("Every address can try the password again.")
        sys.exit()
    charts = Charts(folder)
    server = make_server(sys.argv[1], int(sys.argv[2]), charts, Door(folder))
    threading.Thread(target=update_forever, daemon=True).start()
    threading.Thread(target=back_up_forever, args=(charts,), daemon=True).start()
    print(f"listening on http://{sys.argv[1]}:{sys.argv[2]}", flush=True)
    server.serve_forever()
