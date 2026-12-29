'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../js/undo.js'),'utf8'),{filename:'undo.js'});

test('steps go back and forward in order, and a new change ends redo',()=>{
 const h=newHistory();let is='a';
 const change=to=>{addStep(h,is,'x');is=to},go=redo=>{const s=takeStep(h,is,redo);if(s)is=s.was;return is};
 change('b');change('c');
 assert.equal(go(),'b');assert.equal(go(),'a');assert.equal(go(),'a');
 assert.equal(go(true),'b');assert.equal(go(true),'c');assert.equal(go(true),'c');
 go();change('d');assert.equal(h.fwd.length,0);assert.equal(go(),'b');assert.equal(go(),'a');
});
test('letters typed quickly are one step, until a pause, another kind or an undo',()=>{
 const h=newHistory();
 addStep(h,'','', 'text',1000);addStep(h,'a','','text',1500);addStep(h,'ab','','text',2300);
 assert.equal(h.back.length,1);
 addStep(h,'abc','','text',3300);assert.equal(h.back.length,2);
 addStep(h,'abcd','','title',3400);addStep(h,'abcd','',null,3500);addStep(h,'abcd','',null,3501);assert.equal(h.back.length,5);
 addStep(h,'e','','text',3600);takeStep(h,'f');addStep(h,'e','','text',3700);assert.equal(h.back.length,6);assert.equal(h.fwd.length,0);
});
test('the history does not grow without end',()=>{
 const h=newHistory();for(let i=0;i<500;i++)addStep(h,i,'');
 assert.equal(h.back.length,UNDO_MAX);assert.equal(takeStep(h,500).was,499);
});
