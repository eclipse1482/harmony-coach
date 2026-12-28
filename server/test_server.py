"""Run with: python3 -m unittest discover server"""
import http.client, json, sqlite3, tempfile, threading, unittest
from pathlib import Path
from unittest import mock
import server
from server import Door, Store, Visitor, make_server

ONE, TWO = "a" * 32, "b" * 32
PASSWORD = "octopus ink 8"
OUTSIDE = {"Host": "charts.example.com", "X-Forwarded-For": "203.0.113.9", "Origin": "https://charts.example.com"}


def chart(id=ONE, at=1000, **more):
    return {"kind": "charts", "id": id, "changedAt": at, "data": {"title": "Test", "text": "G\nla", "key": "G", "to": "Bb", **more}}


class ServerTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        site = self.folder / "site"
        for path in ("index.html", "js/app.js", "server/server.py", ".git/config", "js/.hidden"):
            (site / path).parent.mkdir(parents=True, exist_ok=True)
            (site / path).write_text("the app" if path == "index.html" else path)
        self.store, self.door = Store(self.folder / "data"), Door(self.folder / "data")
        self.server = make_server("127.0.0.1", 0, self.store, self.door, site)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.cookie = None

    def call(self, method, path, body=None, headers={}):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port)
        sent = {"X-Harmony-Coach": "1", **({"Cookie": self.cookie} if self.cookie else {}), **headers}
        connection.request(method, path, json.dumps(body) if isinstance(body, dict) else body, {k: v for k, v in sent.items() if v})
        answer = connection.getresponse()
        data = answer.read()
        self.set_cookie = answer.getheader("Set-Cookie")
        connection.close()
        try:
            return answer.status, json.loads(data)
        except ValueError:
            return answer.status, data

    def sign_in(self):
        self.assertEqual(self.call("POST", "/api/choose-password", {"password": PASSWORD})[0], 200)
        self.cookie = self.set_cookie.split(";")[0]

    def sync(self, *changes, since=0, library=None):
        status, reply = self.call("POST", "/api/sync", {"library": library or self.store.library, "since": since, "changes": changes})
        self.assertEqual(status, 200)
        return reply

    def test_only_the_app_is_served(self):
        self.assertEqual(self.call("GET", "/")[1], b"the app")
        self.assertEqual(self.call("GET", "/js/app.js?v=1")[0], 200)
        for path in ("/server/server.py", "/.git/config", "/%2egit/config", "/js/../.git/config", "/js/%2e%2e/server/server.py", "//.git/config", "/js/.hidden", "/js/", "/README.md"):
            for method in ("GET", "HEAD"):
                self.assertEqual(self.call(method, path)[0], 404, path)

    def test_nothing_without_signing_in(self):
        self.assertEqual(self.call("POST", "/api/sync", {}), (401, {"choose": True}))
        self.sign_in()
        self.sync()
        for cookie in (None, "harmony-coach=", "harmony-coach=wrong"):
            self.cookie = cookie
            self.assertEqual(self.call("POST", "/api/sync", {}), (401, {"choose": False}))

    def test_first_password_only_at_home(self):
        self.assertEqual(self.call("POST", "/api/sync", {}, OUTSIDE), (401, {"choose": False}))
        for headers in (OUTSIDE, {"X-Real-IP": "192.168.1.5"}, {"Host": "charts.example.com"}):
            self.assertEqual(self.call("POST", "/api/choose-password", {"password": PASSWORD}, headers)[0], 403)
        self.assertEqual(self.call("POST", "/api/choose-password", {"password": "short"})[0], 400)
        self.sign_in()
        self.assertEqual(self.call("POST", "/api/choose-password", {"password": "another password"})[0], 409)

    def test_signing_in_from_outside(self):
        self.sign_in()
        self.cookie = None
        self.assertEqual(self.call("POST", "/api/sign-in", {"password": PASSWORD}, {**OUTSIDE, "Origin": "http://charts.example.com"})[0], 403)
        self.assertEqual(self.call("POST", "/api/sign-in", {"password": PASSWORD}, {**OUTSIDE, "X-Harmony-Coach": None})[0], 403)
        self.assertEqual(self.call("POST", "/api/sign-in", {"password": PASSWORD}, OUTSIDE)[0], 200)
        self.assertIn("; Secure", self.set_cookie)
        self.assertIn("; HttpOnly", self.set_cookie)

    def test_guessing_is_stopped(self):
        self.sign_in()
        guess = lambda way, password="nope": self.call("POST", "/api/sign-in", {"password": password}, {**OUTSIDE, "X-Forwarded-For": way})[0]
        # Made-up earlier addresses don't give more tries.
        self.assertEqual([guess(f"198.51.100.{i}, 203.0.113.9") for i in range(6)], [403] * 5 + [429])
        self.assertEqual(guess("203.0.113.9", PASSWORD), 429)
        self.assertEqual(guess("203.0.113.10", PASSWORD), 200)
        self.sync()

    def guess(self, way, password="nope", **more):
        """Through the reverse proxy at 192.168.1.2. Returns what is wrong, or None."""
        return self.door.check(password, Visitor("192.168.1.2", way, **more))

    def test_guessing_gets_an_address_banned(self):
        self.door.choose(PASSWORD)
        clock = mock.patch.object(server.time, "time", return_value=1e9)
        now = clock.start()
        self.addCleanup(clock.stop)
        for then in ("wait", "wait", "banned"):
            # A new made-up address in front of the real one each time doesn't help.
            self.assertEqual([self.guess(f"8.8.4.{i}, 8.8.8.8") for i in range(6)], ["wrong"] * 5 + [then])
            now.return_value += 3601
        self.assertEqual(self.guess("8.8.8.8", PASSWORD), "banned")
        self.assertEqual(Door(self.folder / "data").check(PASSWORD, Visitor("192.168.1.2", "8.8.8.8")), "banned")  # after a restart too
        # Nobody else is: not someone else outside, not home, and not when a device at home makes up the address.
        self.assertIsNone(self.guess("8.8.4.4", PASSWORD))
        self.assertIsNone(self.door.check(PASSWORD, Visitor("192.168.1.9", at_home=True)))
        self.assertIsNone(self.door.check(PASSWORD, Visitor("192.168.1.66", "8.8.8.8")))
        log = (self.folder / "data" / "sign-ins.log").read_text()
        self.assertEqual((log.count("WRONG PASSWORD from 8.8.8.8 through"), log.count("BANNED"), log.count("signed in")), (15, 1, 3))
        self.assertNotIn("nope", log)
        now.return_value += 30 * 86400
        self.assertIsNone(self.guess("8.8.8.8", PASSWORD))

    def test_home_addresses_are_never_banned(self):
        self.door.choose(PASSWORD)
        with mock.patch.object(server, "TRIES_BEFORE_BAN", 1):
            for visitor in (Visitor("192.168.1.9", at_home=True), Visitor("192.168.1.2", "192.168.1.1"), Visitor("192.168.1.2", "odd")):
                self.assertEqual([self.door.check(p, visitor) for p in ("nope", PASSWORD)], ["wrong", None])
            self.assertEqual([self.guess("8.8.8.8"), self.guess("8.8.8.8", PASSWORD)], ["wrong", "banned"])
            self.door.unban()
            self.assertIsNone(self.guess("8.8.8.8", PASSWORD))

    def test_many_addresses_cannot_lock_out_home(self):
        self.door.choose(PASSWORD)
        self.assertEqual([self.guess(f"8.8.8.{i}") for i in range(22)], ["wrong"] * 20 + ["busy"] * 2)
        self.assertIsNone(self.door.check(PASSWORD, Visitor("192.168.1.9", at_home=True)))

    def test_ipv6_neighbours_are_one_visitor(self):
        name = lambda way: Visitor("192.168.1.2", way).name
        self.assertEqual(name("2606:4700:1:2::1"), name("2606:4700:1:2:ffff::9"))
        self.assertNotEqual(name("2606:4700:1:2::1"), name("2606:4700:1:3::1"))
        self.assertEqual(name("::ffff:8.8.8.8"), name("8.8.8.8"))

    def test_forgetting_signs_everyone_out(self):
        self.sign_in()
        self.door.forget()
        self.assertEqual(self.call("POST", "/api/sync", {}), (401, {"choose": True}))

    def test_devices_get_what_they_have_not_seen(self):
        self.sign_in()
        first = self.sync(chart())
        self.assertEqual((first["records"], first["refused"]), ([], []))
        self.assertEqual(self.sync(since=first["seq"])["records"], [])
        self.assertEqual(self.sync(since=first["seq"], library="another")["records"], [chart()])
        second = self.sync({"kind": "charts", "id": ONE, "changedAt": 2000, "deleted": True}, chart(TWO))
        self.assertEqual([r["data"] is None for r in self.sync(since=first["seq"])["records"]], [True, False])
        self.assertEqual(second["seq"], 3)

    def test_newest_change_wins(self):
        self.sign_in()
        seq = self.sync(chart(at=2000, title="new"))["seq"]
        self.assertEqual(self.sync(chart(at=1000, title="old"), since=seq)["records"][0]["data"]["title"], "new")
        self.sync(chart(at=9e15, title="clock ahead"))
        self.assertLess(self.sync()["records"][0]["changedAt"], 9e15)

    def test_odd_charts_are_refused_and_the_rest_saved(self):
        self.sign_in()
        odd = [chart("x!"), chart(key="<b>"), chart(text=5), chart(more=1), chart(text="x" * 100_001), chart(at="1"), chart(at=-1), "odd", {"kind": "charts", "id": ONE, "changedAt": 1}]
        self.assertEqual(len(self.sync(*odd, chart(TWO))["refused"]), len(odd))
        self.assertEqual([r["id"] for r in self.sync()["records"]], [TWO])

    def test_there_is_a_limit(self):
        self.sign_in()
        with mock.patch.object(server, "MOST", {"charts": 1, "songs": 1}):
            self.assertEqual(self.sync(chart(), chart(TWO))["refused"], [{"kind": "charts", "id": TWO, "full": True}])
            self.assertEqual(self.sync({"kind": "charts", "id": ONE, "changedAt": 2000, "deleted": True}, chart(TWO))["refused"], [])
        with mock.patch.object(server, "MOST_TEXT", 300):
            self.assertEqual(self.sync(chart(TWO, 3000, text="x" * 500))["refused"], [{"kind": "charts", "id": TWO, "full": True}])

    def song(self, *files, at=1000, id="song01"):
        return {"kind": "songs", "id": id, "changedAt": at, "data": {"title": "Song", "state": {"key": 7}, "info": {}, "files": list(files)}}

    def test_a_song_comes_with_its_files(self):
        self.sign_in()
        sound = bytes(range(256)) * 9000
        self.assertEqual(self.sync(self.song(ONE))["refused"], [{"kind": "songs", "id": "song01"}])
        self.assertEqual(self.call("POST", "/api/missing-files", {"names": [ONE, TWO]})[1], {"missing": [ONE, TWO]})
        for _ in range(2):  # sent again after a lost reply
            self.assertEqual(self.call("PUT", f"/api/files/{ONE}", sound), (200, {}))
        self.assertEqual(self.store.used, len(sound))
        self.assertEqual(self.call("POST", "/api/missing-files", {"names": [ONE, TWO]})[1], {"missing": [TWO]})
        self.assertEqual(self.sync(self.song(ONE))["refused"], [])
        self.assertEqual(self.call("GET", f"/api/files/{ONE}"), (200, sound))
        self.assertEqual(self.sync()["records"], [self.song(ONE)])

    def test_files_are_guarded(self):
        self.sign_in()
        self.assertEqual(self.call("PUT", f"/api/files/{ONE}", b"x", {"X-Harmony-Coach": None})[0], 403)
        for name in ("..%2fharmony.sqlite", "../harmony.sqlite", "", "x"):
            self.assertEqual(self.call("PUT", f"/api/files/{name}", b"x")[0], 404)
            self.assertEqual(self.call("GET", f"/api/files/{name}")[0], 404)
        with mock.patch.object(server, "MOST_IN_FILE", 3):
            self.assertEqual(self.call("PUT", f"/api/files/{ONE}", b"1234")[0], 413)
        with mock.patch.object(server, "MOST_FILES", 3):
            self.assertEqual(self.call("PUT", f"/api/files/{ONE}", b"1234")[0], 507)
        self.assertEqual((self.store.used, list(self.store.files.iterdir())), (0, []))
        self.cookie = None
        self.assertEqual(self.call("PUT", f"/api/files/{ONE}", b"x")[0], 401)
        self.assertEqual(self.call("GET", f"/api/files/{ONE}")[0], 401)
        self.assertEqual(self.call("POST", "/api/missing-files", {"names": []})[0], 401)

    def test_unused_files_go_after_a_while(self):
        self.sign_in()
        for name in (ONE, TWO):
            self.call("PUT", f"/api/files/{name}", b"1234")
        self.sync(self.song(ONE))
        self.store.tidy()
        self.assertEqual(self.store.used, 8)
        later = server.time.time() + 16 * 86400
        with mock.patch.object(server.time, "time", return_value=later):
            self.store.tidy()
        self.assertEqual([f.name for f in self.store.files.iterdir()], [ONE])
        self.assertEqual(self.store.used, 4)

    def test_backup(self):
        self.sign_in()
        self.sync(chart())
        self.store.back_up()
        self.store.back_up()
        [copy] = (self.folder / "data" / "backups").iterdir()
        db = sqlite3.connect(copy)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM records").fetchone()[0], 1)
        self.assertNotEqual(db.execute("SELECT id FROM library").fetchone()[0], self.store.library)
        db.close()


if __name__ == "__main__":
    unittest.main()
