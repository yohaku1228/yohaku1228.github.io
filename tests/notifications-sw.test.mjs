import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

test('built Service Worker preserves offline handlers and displays/routs pushes without external navigation',async()=>{
 const handlers={},shown=[],posted=[],opened=[];
 const self={location:{origin:'https://kakei-to-card.pages.dev'},registration:{scope:'https://kakei-to-card.pages.dev/',showNotification:async(title,options)=>shown.push({title,...options})},addEventListener:(type,handler)=>handlers[type]=handler,clients:{matchAll:async()=>[{url:'https://kakei-to-card.pages.dev/',postMessage:m=>posted.push(m),focus:async()=>{}}],openWindow:async url=>opened.push(url)}};
 let random = 0;
 const math = Object.create(Math);math.random=()=>random;
 vm.runInNewContext(await readFile('public/sw.js','utf8'),{self,URL,Response,console,Math:math});
 for(const name of ['install','activate','fetch','push','notificationclick'])assert.equal(typeof handlers[name],'function');
 let pending;handlers.push({data:{json:()=>({title:'🍽 今日の晩ごはん予定',body:'カレー',path:'/?view=dinner',tag:'morning:2026-12-06:dinner'})},waitUntil:p=>pending=p});await pending;
 assert.equal(shown[0].body,'カレー');assert.equal(shown[0].renotify,false);
 assert.match(shown[0].icon,/companions\/notifications\/cloud\.png$/);
 handlers.notificationclick({notification:{data:shown[0].data,close(){}},waitUntil:p=>pending=p});await pending;
 assert.equal(posted[0].view,'dinner');assert.equal(opened.length,0);
 self.clients.matchAll=async()=>[];
 random=.99;
 handlers.push({data:{json:()=>({path:'https://untrusted.test/'})},waitUntil:p=>pending=p});await pending;
 handlers.notificationclick({notification:{data:shown[1].data,close(){}},waitUntil:p=>pending=p});await pending;
 assert.equal(opened[0],'https://kakei-to-card.pages.dev/?view=home');
 assert.match(shown[1].icon,/companions\/notifications\/stars\.png$/);
});
