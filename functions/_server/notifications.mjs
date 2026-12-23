import { defaultNotificationSettings, booleanSettings, morningTimes, expenseContext, morningContext, expenseMessages, morningMessages, previewExpense, previewMorning } from '../../shared/notifications.ts';
import { validateSubscription, sendWebPush } from './web-push.mjs';

const response = (status,data) => Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const nowIso = () => new Date().toISOString();
export const deviceId = request => /^[a-f0-9-]{36}$/i.test(request.headers.get('X-MoneyFlow-Device') || '') ? request.headers.get('X-MoneyFlow-Device') : '';
export async function getNotificationSettings(db) {
 const row = await db.prepare('SELECT * FROM notification_settings WHERE id=1').first();
 if (!row) throw Error('Notification migration missing');
 const settings = {...defaultNotificationSettings,morning_time:row.morning_time};
 for (const key of booleanSettings) settings[key] = !!row[key];
 return {settings,revision:row.revision};
}
export function validSettings(input) {
 return !!input && morningTimes.includes(input.morning_time) && booleanSettings.every(key => typeof input[key] === 'boolean');
}
export function expenseEventStatements(db, previous, next, commitId, actor) {
 if (!previous || !Array.isArray(next.transactions)) return [];
 const oldIds = new Set((previous.transactions || []).map(t => t.id)), statements = [], now = nowIso();
 for (const transaction of next.transactions) {
  if (!transaction || typeof transaction.id !== 'string' || transaction.id.length > 200 || oldIds.has(transaction.id) || !Array.isArray(transaction.items)) continue;
  try {
   const payload = expenseContext(next,transaction);
   if (!Number.isSafeInteger(payload.amount)) continue;
   statements.push(db.prepare(`INSERT OR IGNORE INTO notification_events(id,kind,actor_id,payload,created_at)
    SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM notification_save_commits WHERE id=?)`)
    .bind('expense:'+transaction.id,'expense',actor,JSON.stringify(payload),now,commitId));
  } catch { /* Malformed optional notification fields must not change ledger validation. */ }
 }
 return statements;
}
export function jstSlot(timestamp) {
 const value = new Date(timestamp + 9*3600000).toISOString();
 return {date:value.slice(0,10),time:value.slice(11,16)};
}
export async function enqueueMorning(env,timestamp=Date.now()) {
 const {settings} = await getNotificationSettings(env.DB), slot = jstSlot(timestamp);
 if (slot.time !== settings.morning_time || !settings.dinner_enabled && !settings.budget_enabled) return false;
 const row = await env.DB.prepare('SELECT ledger FROM household_ledger WHERE id=1').first();
 if (!row) return false;
 const context = morningContext(JSON.parse(row.ledger),slot.date);
 const created = await env.DB.prepare('INSERT OR IGNORE INTO notification_events(id,kind,actor_id,payload,created_at) VALUES(?,?,?,?,?) RETURNING id')
  .bind('morning:'+slot.date,'morning','',JSON.stringify(context),nowIso()).first();
 return !!created;
}
export async function dispatchNotifications(env, sender=sendWebPush, eventId=null) {
 if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return {sent:0,failed:0};
 const {settings} = await getNotificationSettings(env.DB);
 const events = (await env.DB.prepare('SELECT * FROM notification_events WHERE completed_at IS NULL AND (? IS NULL OR id=?) ORDER BY created_at LIMIT 10').bind(eventId,eventId).all()).results;
 let sent=0,failed=0,requests=0;
 for (const event of events) {
  if (Date.parse(event.created_at)<Date.now()-7200000) { await env.DB.prepare('UPDATE notification_events SET completed_at=? WHERE id=?').bind(nowIso(),event.id).run();continue; }
  const context = JSON.parse(event.payload);
  if (event.actor_id) context.actorLabel = (await env.DB.prepare('SELECT device_label FROM push_subscriptions WHERE id=?').bind(event.actor_id).first())?.device_label || '';
  const messages = event.kind==='arrival'
   ? [{kind:'arrival',title:'仕事終わりました！！',body:context.actorLabel ? context.actorLabel+'からのお知らせです。' : '家族からのお知らせです。',path:'/?view=home'}]
   : event.kind==='expense' ? expenseMessages(settings,context) : morningMessages(settings,context);
  const subscriptions = (await env.DB.prepare('SELECT * FROM push_subscriptions WHERE enabled=1 AND created_at<=? AND vapid_public_key=? ORDER BY id LIMIT 20').bind(event.created_at,env.VAPID_PUBLIC_KEY).all()).results;
  for (const sub of subscriptions) {
   if (event.kind==='expense' && !sub.receive_own && event.actor_id===sub.id) continue;
   for (const message of messages) {
    if (requests>=16) return {sent,failed};
    await env.DB.prepare('INSERT OR IGNORE INTO notification_deliveries(event_id,subscription_id,message_kind) VALUES(?,?,?)').bind(event.id,sub.id,message.kind).run();
    const now = Math.floor(Date.now()/1000);
    const claim = await env.DB.prepare(`UPDATE notification_deliveries SET status='sending',attempts=attempts+1,lease_until=?
     WHERE event_id=? AND subscription_id=? AND message_kind=? AND attempts<5
     AND ((status='pending' AND next_attempt<=?) OR (status='sending' AND lease_until<?)) RETURNING attempts`)
     .bind(now+60,event.id,sub.id,message.kind,now,now).first();
    if (!claim) continue;
    requests++;
    let outcome; try {outcome=await sender(sub,{...message,tag:event.id+':'+message.kind},env)} catch {outcome={ok:false,status:0}}
    if (outcome.status===404 || outcome.status===410) await env.DB.prepare('DELETE FROM push_subscriptions WHERE id=? AND endpoint=?').bind(sub.id,sub.endpoint).run();
    const retry = !outcome.ok && (outcome.status===0 || outcome.status===429 || outcome.status>=500) && claim.attempts<5;
    await env.DB.prepare('UPDATE notification_deliveries SET status=?,lease_until=0,next_attempt=?,sent_at=?,last_status=? WHERE event_id=? AND subscription_id=? AND message_kind=?')
     .bind(outcome.ok?'sent':retry?'pending':'failed',now+Math.min(3600,60*2**claim.attempts),outcome.ok?nowIso():null,outcome.status,event.id,sub.id,message.kind).run();
    outcome.ok ? sent++ : failed++;
   }
  }
  const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM notification_deliveries WHERE event_id=? AND status IN ('pending','sending')").bind(event.id).first();
  if (!pending.n) await env.DB.prepare('UPDATE notification_events SET completed_at=? WHERE id=?').bind(nowIso(),event.id).run();
 }
 return {sent,failed};
}
export async function notificationsApi(request,env,ctx,readJson) {
 const path=new URL(request.url).pathname, id=deviceId(request);
 if (!id) return response(400,{error:'この端末の識別情報を確認できません。画面を開き直してください。'});
 if (path==='/api/notifications' && request.method==='GET') {
  const current=await getNotificationSettings(env.DB);
  const device=await env.DB.prepare('SELECT d.id,d.device_label,COALESCE(s.enabled,0) AS enabled,d.receive_own FROM notification_devices d LEFT JOIN push_subscriptions s ON s.id=d.id WHERE d.id=?').bind(id).first()
    || await env.DB.prepare('SELECT id,device_label,enabled,receive_own FROM push_subscriptions WHERE id=?').bind(id).first();
  return response(200,{...current,device,publicKey:env.VAPID_PUBLIC_KEY||'',configured:!!env.VAPID_PRIVATE_KEY});
 }
 const body=await readJson(request,16000);
 if (path==='/api/notifications/arrival' && request.method==='POST') {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return response(503,{error:'通知の配信設定が完了していません。'});
  const now=nowIso();
  const devices=await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE enabled=1 AND vapid_public_key=?').bind(env.VAPID_PUBLIC_KEY).first();
  if (devices.n<2) return response(409,{error:'両方のiPhoneで「設定 → 通知設定」から通知をONにしてください。'});
  const eventId='arrival:'+crypto.randomUUID();
  const created=await env.DB.prepare(`INSERT INTO notification_events(id,kind,actor_id,payload,created_at)
   SELECT ?,'arrival',?,'{}',? WHERE NOT EXISTS (
    SELECT 1 FROM notification_events WHERE kind='arrival' AND actor_id=? AND created_at>?
   ) RETURNING id`).bind(eventId,id,now,id,new Date(Date.now()-30000).toISOString()).first();
  if (!created) return response(429,{error:'仕事終了の通知は送信済みです。30秒ほどお待ちください。'});
  const {sent,failed}=await dispatchNotifications(env,sendWebPush,eventId);
  return response(200,{sent,failed,total:devices.n});
 }
 if (path==='/api/notifications/settings' && request.method==='PUT') {
  if (!validSettings(body?.settings) || !Number.isSafeInteger(body.revision) || typeof body.device_label!=='string' || body.device_label.length>40 || typeof body.receive_own!=='boolean') return response(400,{error:'通知設定の内容を確認してください。'});
  const stamp=crypto.randomUUID(), savedAt=nowIso();
  const result=await env.DB.batch([
   env.DB.prepare(`UPDATE notification_settings SET morning_time=?,${booleanSettings.map(k=>k+'=?').join(',')},revision=revision+1,updated_at=? WHERE id=1 AND revision=? RETURNING revision`)
    .bind(body.settings.morning_time,...booleanSettings.map(k=>Number(body.settings[k])),savedAt,body.revision),
   env.DB.prepare('INSERT INTO notification_save_commits(id,created_at) SELECT ?,? WHERE changes()=1').bind(stamp,savedAt),
   env.DB.prepare('UPDATE push_subscriptions SET device_label=?,receive_own=?,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM notification_save_commits WHERE id=?)')
    .bind(body.device_label,Number(body.receive_own),nowIso(),id,stamp),
   env.DB.prepare('INSERT INTO notification_devices(id,device_label,receive_own,updated_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM notification_save_commits WHERE id=?) ON CONFLICT(id) DO UPDATE SET device_label=excluded.device_label,receive_own=excluded.receive_own,updated_at=excluded.updated_at')
    .bind(id,body.device_label,Number(body.receive_own),nowIso(),stamp)
  ]);
  return result[0].results.length ? response(200,{revision:result[0].results[0].revision}) : response(409,{error:'別の端末で通知設定が変更されました。再読み込みして確認してください。'});
 }
 if (path==='/api/notifications/subscription' && request.method==='PUT') {
  if (body?.enabled===false) {await env.DB.prepare('UPDATE push_subscriptions SET enabled=0,updated_at=? WHERE id=?').bind(nowIso(),id).run();return response(200,{enabled:false})}
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return response(503,{error:'通知の配信設定が完了していません。'});
  if (body?.enabled!==true || typeof body.device_label!=='string' || body.device_label.length>40 || typeof body.receive_own!=='boolean' || !await validateSubscription(body.subscription)) return response(400,{error:'通知の購読情報を確認できません。'});
  const count=await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE id<>? AND enabled=1').bind(id).first();
  if (count.n>=20) return response(409,{error:'登録端末が上限に達しています。使っていない端末の通知を解除してください。'});
  const s=body.subscription, now=nowIso();
  // A reinstall may retain the browser subscription with a new local device ID.
  await env.DB.batch([
   env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint=? AND id<>?').bind(s.endpoint,id),
   env.DB.prepare(`INSERT INTO push_subscriptions(id,endpoint,p256dh,auth,device_label,enabled,receive_own,vapid_public_key,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth=excluded.auth,device_label=excluded.device_label,enabled=1,receive_own=excluded.receive_own,vapid_public_key=excluded.vapid_public_key,
    created_at=CASE WHEN push_subscriptions.enabled=0 OR push_subscriptions.endpoint<>excluded.endpoint THEN excluded.created_at ELSE push_subscriptions.created_at END,updated_at=excluded.updated_at`)
    .bind(id,s.endpoint,s.keys.p256dh,s.keys.auth,body.device_label,Number(body.receive_own),env.VAPID_PUBLIC_KEY,now,now),
   env.DB.prepare('INSERT INTO notification_devices(id,device_label,receive_own,updated_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET device_label=excluded.device_label,receive_own=excluded.receive_own,updated_at=excluded.updated_at')
    .bind(id,body.device_label,Number(body.receive_own),now)
  ]);
  return response(200,{enabled:true});
 }
 if (path==='/api/notifications/diagnostic' && request.method==='POST') {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return response(503,{error:'通知の配信設定が完了していません。'});
  const now=Math.floor(Date.now()/1000);
  const claimed=await env.DB.prepare('INSERT INTO notification_test_limits(device_id,last_test) VALUES(?,?) ON CONFLICT(device_id) DO UPDATE SET last_test=excluded.last_test WHERE notification_test_limits.last_test<=?-30 RETURNING device_id').bind(id,now,now).first();
  if (!claimed) return response(429,{error:'30秒ほど待ってからもう一度お試しください。'});
  const subscriptions=(await env.DB.prepare('SELECT * FROM push_subscriptions WHERE enabled=1 AND vapid_public_key=? ORDER BY id LIMIT 20').bind(env.VAPID_PUBLIC_KEY).all()).results;
  if (!subscriptions.length) return response(409,{error:'通知を受け取る端末が登録されていません。iPhoneで通知をONにしてください。'});
  const results=[];
  const tag='diagnostic:'+crypto.randomUUID();
  for (const sub of subscriptions) {
   let result;try {result=await sendWebPush(sub,{kind:'test',title:'MoneyFlow Manager｜通知の動作確認',body:'これは通知のテストです。家計データは変更していません。',path:'/?view=home',tag},env)}catch {result={ok:false,status:0}}
   if (result.status===404||result.status===410) await env.DB.prepare('DELETE FROM push_subscriptions WHERE id=? AND endpoint=?').bind(sub.id,sub.endpoint).run();
   results.push({device:sub.device_label||'登録端末',accepted:result.ok,status:result.status});
  }
  return response(200,{accepted:results.filter(r=>r.accepted).length,total:results.length,results});
 }
 if (path==='/api/notifications/test' && request.method==='POST') {
  if (!validSettings(body?.settings) || !['expense','dinner','budget','morning'].includes(body.kind)) return response(400,{error:'プレビューの設定を確認してください。'});
  const sub=await env.DB.prepare('SELECT * FROM push_subscriptions WHERE id=? AND enabled=1').bind(id).first();
  if (!sub) return response(400,{error:'先にこの端末の通知をONにしてください。'});
  const now=Math.floor(Date.now()/1000);
  const claimed=await env.DB.prepare('INSERT INTO notification_test_limits(device_id,last_test) VALUES(?,?) ON CONFLICT(device_id) DO UPDATE SET last_test=excluded.last_test WHERE notification_test_limits.last_test<=?-10 RETURNING device_id').bind(id,now,now).first();
  if (!claimed) return response(429,{error:'10秒ほど待ってからもう一度お試しください。'});
  const messages=body.kind==='expense'?expenseMessages(body.settings,previewExpense):morningMessages({...body.settings,dinner_enabled:body.settings.dinner_enabled&&body.kind!=='budget',budget_enabled:body.settings.budget_enabled&&body.kind!=='dinner',combine_morning:body.kind==='morning'&&body.settings.combine_morning},previewMorning);
  if (!messages.length) return response(400,{error:'この通知はOFFです。項目をONにしてお試しください。'});
  let accepted=0;
  for (const m of messages) {
   let result;try{result=await sendWebPush(sub,{...m,tag:'test:'+id+':'+m.kind},env)}catch{return response(503,{error:'テスト通知を送信できませんでした。入力内容は残っています。'})}
   if (result.status===404||result.status===410) {await env.DB.prepare('DELETE FROM push_subscriptions WHERE id=?').bind(id).run();return response(410,{error:'通知の登録が無効です。受信をOFFにしてからONにしてください。'})}
   if (!result.ok) return response(503,{error:'プッシュ配信サービスが受け付けませんでした。時間をおいて再試行してください。'});
   accepted++;
  }
  return response(200,{accepted});
 }
 return response(404,{error:'通知の操作が見つかりません。'});
}
