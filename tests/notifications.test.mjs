import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { Miniflare, createFetchMock } from 'miniflare';
import { encryptPayload, vapidAuthorization, base64url, decode64, trustedEndpoint } from '../functions/_server/web-push.mjs';
import { enqueueMorning, dispatchNotifications } from '../functions/_server/notifications.mjs';
import { defaultNotificationSettings as defaults, expenseMessages, morningMessages, morningContext } from '../shared/notifications.ts';
import { starter } from '../refresh/src/seed.ts';
import { foodWeek } from '../refresh/src/finance.ts';

const enc = new TextEncoder(), uuid='11111111-1111-4111-8111-111111111111';
const authEnv={APP_PASSWORD:'test-only-password-at-least-24-characters',SESSION_SECRET:'test-only-secret-at-least-32-characters'};
const concat=(...a)=>new Uint8Array(a.flatMap(x=>[...x]));
async function keys() {
 const receiver=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const pub=new Uint8Array(await crypto.subtle.exportKey('raw',receiver.publicKey));
 const auth=crypto.getRandomValues(new Uint8Array(16));
 const vapid=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',vapid.privateKey);
 return {receiver,pub,auth,vapid,sub:{endpoint:'https://web.push.apple.com/test-endpoint',p256dh:base64url(pub),auth:base64url(auth)},env:{VAPID_PUBLIC_KEY:base64url(await crypto.subtle.exportKey('raw',vapid.publicKey)),VAPID_PRIVATE_KEY:jwk.d,VAPID_SUBJECT:'https://kakei-to-card.pages.dev'}};
}
async function cookie() {
 const payload=`${Math.floor(Date.now()/1000)+86400}.${crypto.randomUUID()}`;
 const key=await crypto.subtle.importKey('raw',enc.encode(authEnv.SESSION_SECRET+':'+authEnv.APP_PASSWORD),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=[...new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(payload)))].map(n=>n.toString(16).padStart(2,'0')).join('');
 return '__Host-kakei-session='+payload+'.'+sig;
}
async function fixture(bindings={},fetchMock) {
 const bundle=await build({entryPoints:['functions/_server/index.mjs'],bundle:true,format:'esm',platform:'browser',target:'es2022',write:false});
 const mf=new Miniflare({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-05-01',d1Databases:['DB'],bindings:{...authEnv,...bindings},fetchMock});
 const db=await mf.getD1Database('DB');
 for(const file of ['worker/migrations/0001_ledger.sql','functions/notification-schema.sql'])for(const sql of (await readFile(file,'utf8')).split(';').filter(s=>s.trim()))await db.prepare(sql).run();
 const ledger=starter();ledger.transactions=[];ledger.defaultBudget.food=60000;ledger.budgets=[];
 await db.prepare('INSERT INTO household_ledger(id,revision,ledger) VALUES(1,1,?)').bind(JSON.stringify(ledger)).run();
 const session=await cookie();
 const request=(path,method='GET',data)=>mf.dispatchFetch('https://test.local/api/'+path,{method,headers:{Cookie:session,Origin:'https://test.local','Content-Type':'application/json','X-MoneyFlow-Device':uuid},body:data===undefined?undefined:JSON.stringify(data)});
 return {mf,db,ledger,request};
}
const tx=(id,amount=3480)=>({id,date:'2026-12-05',merchant:'ヤマザワ',paymentId:'rakuten',memo:'買い物メモ',personal:false,items:[{id:id+'-item',name:'買い物',categoryId:'food',quantity:1,amount,discount:0}]});
test('arrival sends high urgency to both devices even when the sender disables own expense alerts',async()=>{
 const pair=await keys(), mock=createFetchMock();
 mock.disableNetConnect();
 const f=await fixture(pair.env,mock);
 try {
  assert.equal((await f.request('notifications/arrival','POST',{})).status,409);
  for(const [id,path] of [[uuid,'sender'],['22222222-2222-4222-8222-222222222222','partner']]){
   mock.get('https://web.push.apple.com').intercept({path:'/'+path,method:'POST',headers:{urgency:'high'}}).reply(201,'');
   await f.db.prepare('INSERT INTO push_subscriptions(id,endpoint,p256dh,auth,enabled,receive_own,vapid_public_key,created_at,updated_at) VALUES(?,?,?,?,1,0,?,?,?)')
    .bind(id,'https://web.push.apple.com/'+path,pair.sub.p256dh,pair.sub.auth,pair.env.VAPID_PUBLIC_KEY,'2020-01-01','2020-01-01').run();
  }
  await f.db.prepare('UPDATE notification_settings SET expense_enabled=0').run();
  const response=await f.request('notifications/arrival','POST',{});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{sent:2,failed:0,total:2});
  assert.equal((await f.request('notifications/arrival','POST',{})).status,429);
  assert.equal((await f.db.prepare('SELECT revision FROM household_ledger WHERE id=1').first()).revision,1);
 }finally{await f.mf.dispose()}
});
test('diagnostic pushes reach every registered device without a sender subscription or financial writes',async()=>{
 const pair=await keys(),mock=createFetchMock();mock.disableNetConnect();const f=await fixture(pair.env,mock);
 try {
  for(const [id,path,status] of [['22222222-2222-4222-8222-222222222222','diagnostic-one',201],['33333333-3333-4333-8333-333333333333','diagnostic-expired',410]]){
   mock.get('https://web.push.apple.com').intercept({path:'/'+path,method:'POST',headers:{urgency:'high'}}).reply(status,'');
   await f.db.prepare('INSERT INTO push_subscriptions(id,endpoint,p256dh,auth,enabled,vapid_public_key,created_at,updated_at) VALUES(?,?,?,?,1,?,?,?)').bind(id,'https://web.push.apple.com/'+path,pair.sub.p256dh,pair.sub.auth,pair.env.VAPID_PUBLIC_KEY,'2020-01-01','2020-01-01').run();
  }
  const response=await f.request('notifications/diagnostic','POST',{});assert.equal(response.status,200);
  const result=await response.json();assert.equal(result.accepted,1);assert.equal(result.total,2);assert.deepEqual(result.results.map(r=>r.status),[201,410]);
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').first()).n,1);
  assert.equal((await f.db.prepare('SELECT revision FROM household_ledger WHERE id=1').first()).revision,1);
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM notification_events').first()).n,0);
  assert.equal((await f.request('notifications/diagnostic','POST',{})).status,429);
 }finally{await f.mf.dispose()}
});
test('RFC8291 payload decrypts with an independent HKDF receiver; RFC8292 JWT signature verifies',async()=>{
 const f=await keys(), message={title:'テスト通知',body:'食費 3,480円',path:'/?view=records',tag:'expense:one'};
 const body=await encryptPayload(f.sub,message);
 assert.equal(new DataView(body.buffer).getUint32(16,false),4096);assert.equal(body[20],65);assert.ok(body.length<=4096);
 const sender=body.slice(21,86),salt=body.slice(0,16);
 const senderKey=await crypto.subtle.importKey('raw',sender,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const shared=await crypto.subtle.deriveBits({name:'ECDH',public:senderKey},f.receiver.privateKey,256);
 const derive=async(input,salt,info,length)=>new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},await crypto.subtle.importKey('raw',input,'HKDF',false,['deriveBits']),length));
 const ikm=await derive(shared,f.auth,concat(enc.encode('WebPush: info\0'),f.pub,sender),256);
 const cek=await derive(ikm,salt,enc.encode('Content-Encoding: aes128gcm\0'),128),nonce=await derive(ikm,salt,enc.encode('Content-Encoding: nonce\0'),96);
 const plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce},await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['decrypt']),body.slice(86)));
 assert.equal(plain.at(-1),2);assert.deepEqual(JSON.parse(new TextDecoder().decode(plain.slice(0,-1))),message);
 const authorization=await vapidAuthorization(f.sub.endpoint,f.env),jwt=authorization.match(/t=([^,]+)/)[1],parts=jwt.split('.');
 const claims=JSON.parse(new TextDecoder().decode(decode64(parts[1])));
 assert.equal(claims.aud,'https://web.push.apple.com');assert.equal(claims.sub,f.env.VAPID_SUBJECT);assert.ok(claims.exp<=Date.now()/1000+86400);
 assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},f.vapid.publicKey,decode64(parts[2]),enc.encode(parts[0]+'.'+parts[1])),true);
 assert.equal(trustedEndpoint('https://web.push.apple.com@127.0.0.1/test'),false);assert.equal(trustedEndpoint('http://web.push.apple.com/test'),false);assert.equal(trustedEndpoint('https://evil.test/push'),false);
});
test('preview switches and morning budget use the existing foodWeek calculation including tax, refunds and over-budget handling',()=>{
 const ledger=starter();ledger.budgets=[];ledger.defaultBudget.food=60000;ledger.transactions=[tx('food1',10000),tx('refund',-500),{...tx('excluded',5000),personal:true},{...tx('tax',1000),externalTax:80}];
 const context=morningContext(ledger,'2026-12-05');assert.equal(context.daily,foodWeek(ledger,'2026-12','2026-12-05').daily);assert.equal(context.remaining,49420);
 const exp={amount:3480,categories:['食費'],store:'ヤマザワ',payment:'楽天カード',memo:'メモ',excluded:false};
 const basic=expenseMessages({...defaults,expense_show_category:false,expense_show_store:false,expense_show_payment:false,expense_show_memo:false},exp)[0].body;
 assert.equal(basic,'3,480円');assert.equal(expenseMessages(defaults,{...exp,excluded:true}).length,0);
 const morning={...context,dinner:[{name:'カレー',note:'サラダ付き'}]};assert.equal(morningMessages(defaults,morning).length,2);assert.equal(morningMessages({...defaults,combine_morning:true},morning).length,1);
 assert.match(morningMessages(defaults,{...morning,remaining:-1000})[1].body,/超えています/);
 assert.doesNotMatch(morningMessages({...defaults,budget_warn_over:false},{...morning,remaining:-1000})[1].body,/超えています/);
 assert.equal(morningMessages({...defaults,dinner_remind_empty:false,budget_enabled:false},{...morning,dinner:[]}).length,0);
});
test('successful new expense commits its outbox atomically; edits, stale revisions and undo do not notify twice',async()=>{
 const f=await fixture();try{
  let data={...f.ledger,transactions:[tx('new1')]};
  assert.equal((await f.request('ledger','PUT',{revision:1,ledger:data})).status,200);
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM notification_events').first()).n,1);
  assert.equal((await f.request('ledger','PUT',{revision:1,ledger:data})).status,409);
  data={...data,transactions:[tx('new1',4000)]};assert.equal((await f.request('ledger','PUT',{revision:2,ledger:data})).status,200);
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM notification_events').first()).n,1);
  assert.equal((await f.request('ledger','PUT',{revision:3,ledger:{...data,transactions:[]}})).status,200);
  assert.equal((await f.request('ledger','PUT',{revision:4,ledger:data})).status,200);
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM notification_events').first()).n,1);
  const current=await f.request('notifications');assert.equal(current.status,200);assert.equal((await current.json()).settings.morning_time,'07:00');
  const noSession=await f.mf.dispatchFetch('https://test.local/api/notifications');assert.equal(noSession.status,401);
 }finally{await f.mf.dispose()}
});
test('concurrent ledger submissions produce an event only for the winning revision',async()=>{
 const f=await fixture();try{
  const results=await Promise.all(['a','b'].map(id=>f.request('ledger','PUT',{revision:1,ledger:{...f.ledger,transactions:[tx(id)]}})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const saved=JSON.parse((await f.db.prepare('SELECT ledger FROM household_ledger WHERE id=1').first()).ledger);
  const events=(await f.db.prepare('SELECT id FROM notification_events').all()).results;
  assert.equal(events.length,1);assert.equal(events[0].id,'expense:'+saved.transactions[0].id);
 }finally{await f.mf.dispose()}
});
test('notification preferences and labels persist before subscription and conflicting saves preserve both',async()=>{
 const f=await fixture();try{
  const body={settings:{...defaults,morning_time:'06:30',combine_morning:true},revision:1,device_label:'ママのiPhone',receive_own:false};
  assert.equal((await f.request('notifications/settings','PUT',body)).status,200);
  const saved=await(await f.request('notifications')).json();assert.equal(saved.settings.morning_time,'06:30');assert.equal(saved.device.device_label,'ママのiPhone');assert.equal(saved.device.receive_own,0);assert.equal(saved.device.enabled,0);
  assert.equal((await f.request('notifications/settings','PUT',{...body,device_label:'競合で上書きしない'})).status,409);
  assert.equal((await(await f.request('notifications')).json()).device.device_label,'ママのiPhone');
  assert.ok(Number.isFinite(Date.parse((await f.db.prepare('SELECT updated_at FROM notification_settings WHERE id=1').first()).updated_at)));
 }finally{await f.mf.dispose()}
});
test('JST schedule and delivery claims prevent duplicate mornings; per-device own filtering, retries and expired endpoint cleanup work',async()=>{
 const f=await fixture(),cryptoKeys=await keys();try{
  const env={DB:f.db,...cryptoKeys.env};
  for(const [id,own]of [[uuid,0],['22222222-2222-4222-8222-222222222222',1]])await f.db.prepare('INSERT INTO push_subscriptions(id,endpoint,p256dh,auth,device_label,enabled,receive_own,vapid_public_key,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?,?,?)').bind(id,cryptoKeys.sub.endpoint+'/'+id,cryptoKeys.sub.p256dh,cryptoKeys.sub.auth,id,own,env.VAPID_PUBLIC_KEY,'2020-01-01','2020-01-01').run();
  await f.request('ledger','PUT',{revision:1,ledger:{...f.ledger,transactions:[tx('notify')]}});
  const delivered=[];const send=async(sub,m)=>{delivered.push({id:sub.id,message:m});return{ok:true,status:201}};
  await dispatchNotifications(env,send);await dispatchNotifications(env,send);assert.equal(delivered.length,1);assert.notEqual(delivered[0].id,uuid);
  assert.equal(await enqueueMorning(env,Date.parse('2026-12-05T21:30:00Z')),false);
  assert.equal(await enqueueMorning(env,Date.parse('2026-12-05T22:00:00Z')),true);
  assert.equal(await enqueueMorning(env,Date.parse('2026-12-05T22:00:00Z')),false);
  const morningCalls=[];await Promise.all([dispatchNotifications(env,async(sub,m)=>{morningCalls.push(m);return{ok:true,status:201}}),dispatchNotifications(env,async(sub,m)=>{morningCalls.push(m);return{ok:true,status:201}})]);
  assert.equal(morningCalls.length,4);
  await f.db.prepare('UPDATE notification_settings SET morning_time=? WHERE id=1').bind('07:30').run();assert.equal(await enqueueMorning(env,Date.parse('2026-12-05T22:30:00Z')),false);
  await f.db.prepare('INSERT INTO notification_events(id,kind,actor_id,payload,created_at) VALUES(?,?,?,?,?)').bind('expense:retry','expense','',JSON.stringify({amount:1,categories:['食費'],store:'店',payment:'カード',memo:'',excluded:false}),new Date().toISOString()).run();
  const a=await dispatchNotifications(env,async()=>({ok:false,status:503}));assert.equal(a.failed,2);
  await f.db.prepare("UPDATE notification_deliveries SET next_attempt=0 WHERE event_id='expense:retry'").run();
  const b=await dispatchNotifications(env,async()=>({ok:false,status:410}));assert.equal(b.failed,2);assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').first()).n,0);
 }finally{await f.mf.dispose()}
});
test('actual Cron scheduled handler sends encrypted separate/combined pushes with native runtime and mocked push service',async()=>{
 const pair=await keys(), mock=createFetchMock();mock.disableNetConnect();let accepted=0;
 mock.get('https://web.push.apple.com').intercept({path:'/test-endpoint',method:'POST'}).reply(()=>{accepted++;return{statusCode:201,data:''}}).persist();
 const bundled=await build({entryPoints:['tests/notification-cron-harness.mjs'],bundle:true,format:'esm',platform:'browser',target:'es2022',write:false});
 const mf=new Miniflare({modules:true,script:bundled.outputFiles[0].text,compatibilityDate:'2026-05-01',d1Databases:['DB'],bindings:pair.env,fetchMock:mock});
 try{
  const db=await mf.getD1Database('DB');for(const file of['worker/migrations/0001_ledger.sql','functions/notification-schema.sql'])for(const sql of(await readFile(file,'utf8')).split(';').filter(s=>s.trim()))await db.prepare(sql).run();
  const ledger=starter();ledger.budgets=[];ledger.defaultBudget.food=60000;
  await db.prepare('INSERT INTO household_ledger(id,revision,ledger) VALUES(1,1,?)').bind(JSON.stringify(ledger)).run();
  await db.prepare('INSERT INTO push_subscriptions(id,endpoint,p256dh,auth,device_label,enabled,receive_own,vapid_public_key,created_at,updated_at) VALUES(?,?,?,?,?,1,1,?,?,?)').bind(uuid,pair.sub.endpoint,pair.sub.p256dh,pair.sub.auth,'テスト端末',pair.env.VAPID_PUBLIC_KEY,'2020-01-01','2020-01-01').run();
  const invoke=async time=>{const r=await mf.dispatchFetch('https://test/',{method:'POST',body:JSON.stringify({time:Date.parse(time)})});assert.equal(r.status,200)};
  await invoke('2026-12-05T22:00:00Z');assert.equal(accepted,2);
  await invoke('2026-12-05T22:00:00Z');assert.equal(accepted,2);
  await db.prepare("UPDATE notification_settings SET morning_time='07:30',combine_morning=1 WHERE id=1").run();
  await invoke('2026-12-05T22:30:00Z');assert.equal(accepted,2);
  await invoke('2026-12-06T22:30:00Z');assert.equal(accepted,3);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM notification_deliveries WHERE status='sent'").first()).n,3);
 }finally{await mf.dispose()}
});
