import { enqueueMorning, dispatchNotifications } from '../functions/_server/notifications.mjs';
export default {
 async scheduled(controller,env,ctx) {
  ctx.waitUntil((async()=>{
   const queued=await enqueueMorning(env,controller.scheduledTime);
   const result=await dispatchNotifications(env);
   console.log(JSON.stringify({event:'notification-cron',queued,...result}));
   const cutoff=new Date(Date.now()-90*86400000).toISOString();
   await env.DB.batch([
    env.DB.prepare('DELETE FROM notification_deliveries WHERE event_id IN (SELECT id FROM notification_events WHERE created_at<?)').bind(cutoff),
    env.DB.prepare('DELETE FROM notification_events WHERE created_at<?').bind(cutoff),
    env.DB.prepare('DELETE FROM notification_save_commits WHERE created_at<?').bind(cutoff)
   ]);
  })());
 },
 async fetch() { return new Response('Not found',{status:404}); }
};
