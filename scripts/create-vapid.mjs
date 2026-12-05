import fs from 'node:fs';
import crypto from 'node:crypto';
const dir=new URL('../.wrangler/',import.meta.url),privateFile=new URL('vapid-private.json',dir);
fs.mkdirSync(dir,{recursive:true});
const config=new URL('../wrangler.toml',import.meta.url),cron=new URL('../notification-cron/wrangler.toml',import.meta.url);
const previous=fs.readFileSync(config,'utf8').match(/VAPID_PUBLIC_KEY\s*=\s*"([^"]+)"/)?.[1];
let d;
if(fs.existsSync(privateFile)&&!process.argv.includes('--rotate'))d=JSON.parse(fs.readFileSync(privateFile,'utf8')).VAPID_PRIVATE_KEY;
else {
 if(previous&&!process.argv.includes('--rotate'))throw Error('VAPIDキーは設定済みです。秘密鍵ファイルがない状態で自動再生成はしません。意図的に切り替える場合だけ --rotate を指定し、各端末を再登録してください。');
 d=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'}).d;
}
const ec=crypto.createECDH('prime256v1');ec.setPrivateKey(Buffer.from(d,'base64url'));const publicKey=ec.getPublicKey().toString('base64url');
if(previous&&previous!==publicKey&&!process.argv.includes('--rotate'))throw Error('既存のVAPID公開鍵と秘密鍵が一致しません。設定は変更しません。');
fs.writeFileSync(privateFile,JSON.stringify({VAPID_PRIVATE_KEY:d}),{mode:0o600});
fs.writeFileSync(new URL('vapid-public.json',dir),JSON.stringify({publicKey}));
for(const file of [config,cron]){
 let s=fs.readFileSync(file,'utf8');
 s=/VAPID_PUBLIC_KEY\s*=/.test(s)?s.replace(/VAPID_PUBLIC_KEY\s*=\s*"[^"]+"/,`VAPID_PUBLIC_KEY = "${publicKey}"`):s.replace('[vars]',`[vars]\nVAPID_PUBLIC_KEY = "${publicKey}"`);
 fs.writeFileSync(file,s);
}
console.log('VAPID設定を準備しました。秘密鍵の値は表示していません。');
