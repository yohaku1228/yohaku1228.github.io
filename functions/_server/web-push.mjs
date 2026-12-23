const text = value => new TextEncoder().encode(value);
export const base64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
export function decode64(value) {
 if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw Error('Invalid push key');
 return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4-value.length%4)%4)), c => c.charCodeAt(0));
}
const concat = (...arrays) => { const result = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0)); let offset = 0; for (const a of arrays) { result.set(a, offset); offset += a.length; } return result; };
const hmac = async (key, data) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name:'HMAC', hash:'SHA-256' }, false, ['sign']), data));
const expand = async (key, info, size) => (await hmac(key, concat(info, new Uint8Array([1])))).slice(0, size);
export function trustedEndpoint(value) {
 try {
  const u = new URL(value);
  return value.length <= 2048 && u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.hash && (u.hostname === 'web.push.apple.com' || u.hostname === 'fcm.googleapis.com' || u.hostname === 'updates.push.services.mozilla.com' || /^[a-z0-9-]+\.push\.services\.mozilla\.com$/.test(u.hostname) || /^[a-z0-9.-]+\.notify\.windows\.com$/.test(u.hostname));
 } catch { return false; }
}
export async function validateSubscription(subscription) {
 if (!subscription || !trustedEndpoint(subscription.endpoint)) return false;
 try {
  const pub = decode64(subscription.keys?.p256dh), auth = decode64(subscription.keys?.auth);
  if (pub.length !== 65 || pub[0] !== 4 || auth.length !== 16) return false;
  await crypto.subtle.importKey('raw', pub, { name:'ECDH', namedCurve:'P-256' }, false, []);
  return true;
 } catch { return false; }
}
export async function encryptPayload(subscription, payload) {
 const plaintext = text(JSON.stringify(payload));
 if (plaintext.length > 3600) throw Error('Push payload too long');
 const ua = decode64(subscription.p256dh ?? subscription.keys.p256dh), auth = decode64(subscription.auth ?? subscription.keys.auth);
 const ephemeral = await crypto.subtle.generateKey({ name:'ECDH', namedCurve:'P-256' }, true, ['deriveBits']);
 const server = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey));
 const recipient = await crypto.subtle.importKey('raw', ua, { name:'ECDH', namedCurve:'P-256' }, false, []);
 const shared = new Uint8Array(await crypto.subtle.deriveBits({ name:'ECDH', public:recipient }, ephemeral.privateKey, 256));
 const ikm = await expand(await hmac(auth, shared), concat(text('WebPush: info\0'), ua, server), 32);
 const salt = crypto.getRandomValues(new Uint8Array(16));
 const prk = await hmac(salt, ikm), cek = await expand(prk, text('Content-Encoding: aes128gcm\0'), 16), nonce = await expand(prk, text('Content-Encoding: nonce\0'), 12);
 const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name:'AES-GCM', iv:nonce, tagLength:128 }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), concat(plaintext, new Uint8Array([2]))));
 const header = new Uint8Array(21); header.set(salt); new DataView(header.buffer).setUint32(16,4096,false); header[20] = server.length;
 return concat(header,server,ciphertext);
}
export async function vapidAuthorization(endpoint, env) {
 const pub = decode64(env.VAPID_PUBLIC_KEY), d = decode64(env.VAPID_PRIVATE_KEY);
 if (pub.length !== 65 || d.length !== 32 || !/^(https:\/\/|mailto:)/.test(env.VAPID_SUBJECT || '')) throw Error('VAPID configuration missing');
 const key = await crypto.subtle.importKey('jwk', { kty:'EC', crv:'P-256', x:base64url(pub.slice(1,33)), y:base64url(pub.slice(33)), d:base64url(d), ext:true }, { name:'ECDSA', namedCurve:'P-256' }, false, ['sign']);
 const head = base64url(text(JSON.stringify({typ:'JWT',alg:'ES256'}))), body = base64url(text(JSON.stringify({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+43200,sub:env.VAPID_SUBJECT})));
 const signed = head + '.' + body;
 return `vapid t=${signed}.${base64url(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,text(signed)))}, k=${env.VAPID_PUBLIC_KEY}`;
}
export async function sendWebPush(subscription, message, env, sender = fetch) {
 if (!trustedEndpoint(subscription.endpoint)) return { ok:false, status:400 };
 const body = await encryptPayload(subscription,message);
 const topic = base64url(await crypto.subtle.digest('SHA-256',text(message.tag || message.title))).slice(0,32);
 const response = await sender(subscription.endpoint,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Authorization:await vapidAuthorization(subscription.endpoint,env),'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'7200',Urgency:message.kind==='arrival'||message.kind==='test'?'high':'normal',Topic:topic},body});
 if (response.body) await response.body.cancel();
 return { ok:response.ok, status:response.status };
}
