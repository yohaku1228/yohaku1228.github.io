import cron from '../notification-cron/index.mjs';
export default { async fetch(request,env) {
 const body=await request.json(), tasks=[];
 await cron.scheduled({scheduledTime:body.time,cron:'0,30 * * * *'},env,{waitUntil:promise=>tasks.push(promise)});
 await Promise.all(tasks);
 return Response.json({ok:true});
} };
