import { useEffect, useState } from 'react'
import { Bell, BellRing } from 'lucide-react'
import { Field, Panel } from './ui'
import { notificationDeviceId } from './notification-device'
import { defaultNotificationSettings, morningTimes, expenseMessages, morningMessages, previewExpense, previewMorning, type NotificationSettings as Preferences, type PushMessage } from '../../shared/notifications'

type Config = { settings: Preferences; revision: number; publicKey: string; configured: boolean; device: { enabled: number; device_label: string; receive_own: number } | null }
async function api(path: string, method = 'GET', body?: unknown) {
 const response = await fetch('/api/notifications' + path, { method, credentials:'same-origin', cache:'no-store', redirect:'error', signal:AbortSignal.timeout(25000), headers:{'Content-Type':'application/json','X-MoneyFlow-Device':notificationDeviceId()}, body:body === undefined ? undefined : JSON.stringify(body) })
 const data = await response.json().catch(() => ({}))
 if (!response.ok) throw Error(data.error || '通知設定を保存できませんでした。入力内容は残っています。')
 return data
}
function Toggle({ label, value, change, disabled = false }: {label:string;value:boolean;change:(value:boolean)=>void;disabled?:boolean}) {
 return <label className="notification-toggle"><span>{label}</span><input type="checkbox" role="switch" checked={value} disabled={disabled} onChange={e=>change(e.target.checked)} /><i aria-hidden="true" /></label>
}
function Preview({ messages }: {messages:PushMessage[]}) {
 return <div className="notification-previews" aria-live="polite">{messages.length ? messages.map(m=><div className="notification-preview" key={m.kind}><small>通知プレビュー（例）</small><b>{m.title}</b><p>{m.body}</p></div>) : <p className="hint">この通知はOFFです。</p>}</div>
}
const keyBytes = (s:string) => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0))
export function NotificationSettings() {
 const supported = 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator
 const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
 const standalone = window.matchMedia('(display-mode: standalone)').matches || !!(navigator as Navigator & {standalone?:boolean}).standalone
 const [permission,setPermission] = useState(supported ? Notification.permission : 'unsupported')
 const [config,setConfig] = useState<Config|null>(null)
 const [settings,setSettings] = useState<Preferences>(defaultNotificationSettings)
 const [label,setLabel] = useState(''), [own,setOwn] = useState(true), [enabled,setEnabled] = useState(false)
 const [busy,setBusy] = useState(false), [notice,setNotice] = useState(''), [error,setError] = useState(''), [loading,setLoading] = useState(true)
 const [testKind,setTestKind] = useState<'expense'|'morning'>('expense')
 const load = async () => {
  setLoading(true); setError('')
  try {
   const result:Config=await api('');setConfig(result);setSettings(result.settings);setLabel(result.device?.device_label || '');setOwn(result.device ? !!result.device.receive_own : true)
   const registration = supported ? await navigator.serviceWorker.getRegistration() : null
   const subscription = await registration?.pushManager.getSubscription()
   setEnabled(!!result.device?.enabled && !!subscription && Notification.permission==='granted')
  } catch(e) {setError((e as Error).message)} finally {setLoading(false)}
 }
 useEffect(()=>{void load()},[])
 useEffect(()=>{const update=()=>setPermission(supported?Notification.permission:'unsupported');window.addEventListener('focus',update);return()=>window.removeEventListener('focus',update)},[supported])
 const patch = (key:keyof Preferences,value:boolean|string)=>{setSettings(old=>({...old,[key]:value}));setNotice('変更を保存してください。')}
 const changeReception = async (value:boolean, repair = false) => {
  if(busy)return
  setBusy(true);setError('');setNotice(value?'通知を準備中…':'通知を解除中…')
  try {
   if(value){
    if(!supported || ios&&!standalone)throw Error('ホーム画面に追加したアイコンから開いてください。')
    if(!config?.configured || !config.publicKey)throw Error('通知の配信設定を確認できません。画面を開き直してください。')
    // The permission request must directly follow the user's tap on iOS.
    const result=await Notification.requestPermission();setPermission(result)
    if(result!=='granted')throw Error('通知が許可されていません。iPhoneの設定から通知を許可してください。')
    const registration=await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('アプリの更新準備中です。一度閉じて開き直してください。')),12000))])
    let subscription=await registration.pushManager.getSubscription()
    if(repair && subscription){await subscription.unsubscribe();subscription=null}
    const expected=keyBytes(config.publicKey)
    if(subscription?.options.applicationServerKey && new Uint8Array(subscription.options.applicationServerKey).some((b,i)=>b!==expected[i])){await subscription.unsubscribe();subscription=null}
    subscription=subscription || await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:expected})
    await api('/subscription','PUT',{enabled:true,subscription:subscription.toJSON(),device_label:label.trim(),receive_own:own})
    setEnabled(true);setNotice('この端末の通知をクラウドに登録しました。')
   }else{
    await api('/subscription','PUT',{enabled:false});setEnabled(false)
    const registration=supported?await navigator.serviceWorker.getRegistration():null
    await (await registration?.pushManager.getSubscription())?.unsubscribe()
    setNotice('この端末への通知を停止しました。')
   }
  }catch(e){setError((e as Error).message);setNotice('')}finally{setBusy(false)}
 }
 const save = async () => {
  if(!config || busy)return
  setBusy(true);setError('');setNotice('クラウドに保存中…')
  try{const result=await api('/settings','PUT',{settings,revision:config.revision,device_label:label.trim(),receive_own:own});setConfig({...config,settings,revision:result.revision});setNotice('クラウドに保存しました。')}catch(e){setError((e as Error).message);setNotice('保存できませんでした。入力内容は残しています。')}finally{setBusy(false)}
 }
 const test = async () => {
  if(busy)return;setBusy(true);setError('');setNotice('テスト通知を送信中…')
  try{const result=await api('/test','POST',{settings,kind:testKind});setNotice(`テスト通知${result.accepted}通を配信サービスに送信しました。端末への表示をご確認ください。`)}catch(e){setError((e as Error).message);setNotice('')}finally{setBusy(false)}
 }
 const expense=expenseMessages(settings,previewExpense),morning=morningMessages(settings,previewMorning)
 const diagnostic=async()=>{
  if(busy)return;setBusy(true);setError('');setNotice('登録端末へテスト送信中…')
  try {const result=await api('/diagnostic','POST',{});setNotice(`登録${result.total}台中${result.accepted}台の通知を配信サービスが受け付けました。${result.results.map((r:{device:string;status:number})=>`${r.device}：${r.status||'通信失敗'}`).join(' / ')}。iPhoneで表示されたかご確認ください。`)}catch(e){setError((e as Error).message);setNotice('')}finally{setBusy(false)}
 }
 if(loading)return <Panel title="通知設定"><p role="status">通知設定を読み込み中…</p></Panel>
 return <div className="stack notification-settings">
  {ios&&!standalone&&<div className="notice"><b>iPhoneで通知を受け取るには</b><p>Safariの共有ボタンから「ホーム画面に追加」し、ホーム画面のアイコンから開いてください。iOS 16.4以降に対応しています。</p></div>}
  <Panel title="この端末の通知">
   <span className="notification-permission">{permission==='unsupported'?'ブラウザ非対応':permission==='granted'?'通知許可済み':'未許可'}</span>
   <fieldset className="notification-fields" disabled={busy||!config}>
    <Toggle label="この端末でプッシュ通知を受け取る" value={enabled} disabled={!supported||ios&&!standalone||!config?.configured} change={value=>{void changeReception(value)}} />
    <Field label="端末名"><input value={label} maxLength={40} placeholder="パパのiPhone・ママのiPhone" onChange={e=>{setLabel(e.target.value);setNotice('変更を保存してください。')}} /></Field>
    <Field label="支出通知の受け取り方"><select value={own?'all':'partner'} onChange={e=>{setOwn(e.target.value==='all');setNotice('変更を保存してください。')}}><option value="all">自分の操作も受け取る</option><option value="partner">パートナーの記録時のみ</option></select></Field>
   </fieldset>
   {permission==='denied'&&<p className="hint">通知が拒否されています。iPhoneの「設定」→「通知」からこのアプリの許可を変更してください。</p>}
   {supported&&(!ios||standalone)&&<button className="quiet" disabled={busy||!config?.configured} onClick={()=>{void changeReception(true,true)}}>通知が届かないとき：この端末を再登録</button>}
   <p className="hint">受信のON/OFF・端末名・受け取り方はこの端末専用です。以下の通知内容と時間は家族で共有します。通知はロック画面にも表示されます。</p>
  </Panel>
  <fieldset className="notification-fields stack" disabled={busy||!config}>
   <Panel title="朝の通知">
    <Field label="通知時間（日本時間）"><select value={settings.morning_time} onChange={e=>patch('morning_time',e.target.value)}>{morningTimes.map(t=><option key={t}>{t}</option>)}</select></Field>
    <Toggle label="朝の2つの通知を1通にまとめる" value={settings.combine_morning} change={v=>patch('combine_morning',v)} />
    <Preview messages={morning} />
   </Panel>
   <Panel title="通知の内容">
    <Toggle label="支出記録時の通知" value={settings.expense_enabled} change={v=>patch('expense_enabled',v)} />
    <details className="notification-options"><summary>支出通知の表示内容</summary>
     <Toggle label="カテゴリーを表示" value={settings.expense_show_category} change={v=>patch('expense_show_category',v)} />
     <Toggle label="店舗名を表示" value={settings.expense_show_store} change={v=>patch('expense_show_store',v)} />
     <Toggle label="支払方法を表示" value={settings.expense_show_payment} change={v=>patch('expense_show_payment',v)} />
     <Toggle label="メモを表示" value={settings.expense_show_memo} change={v=>patch('expense_show_memo',v)} />
     <Toggle label="生活費除外の支出も通知する" value={settings.expense_include_excluded} change={v=>patch('expense_include_excluded',v)} />
    </details><Preview messages={expense} />
    <Toggle label="今日の晩ごはん予定通知" value={settings.dinner_enabled} change={v=>patch('dinner_enabled',v)} />
    <details className="notification-options"><summary>晩ごはん通知の表示内容</summary>
     <Toggle label="料理メモを表示" value={settings.dinner_show_memo} change={v=>patch('dinner_show_memo',v)} />
     <Toggle label="未定の日もリマインドする" value={settings.dinner_remind_empty} change={v=>patch('dinner_remind_empty',v)} />
    </details><Preview messages={morningMessages({...settings,combine_morning:false,budget_enabled:false},previewMorning)} />
    <Toggle label="今日の食費目安通知" value={settings.budget_enabled} change={v=>patch('budget_enabled',v)} />
    <details className="notification-options"><summary>食費通知の表示内容</summary>
     <Toggle label="今月の残予算・残り日数を表示" value={settings.budget_show_detail} change={v=>patch('budget_show_detail',v)} />
     <Toggle label="予算オーバー時は警告に切り替える" value={settings.budget_warn_over} change={v=>patch('budget_warn_over',v)} />
    </details><Preview messages={morningMessages({...settings,combine_morning:false,dinner_enabled:false},previewMorning)} />
   </Panel>
   <div className="actions"><button className="primary" onClick={()=>{void save()}}><Bell size={18} /> {busy?'処理中…':'通知設定を保存'}</button></div>
   <Panel title="動作確認">
    <Field label="テストする通知"><select value={testKind} onChange={e=>setTestKind(e.target.value as typeof testKind)}><option value="expense">支出のプレビュー</option><option value="morning">朝のプレビュー</option></select></Field>
    <button className="quiet" disabled={!enabled} onClick={()=>{void test()}}><BellRing size={18} /> テスト通知を今すぐ送る</button>
    <p className="hint">保存前の設定でも、上の例と同じ内容をこの端末だけに送ります。実際の支出は登録しません。</p>
    <button className="quiet" onClick={()=>{void diagnostic()}}>登録済みの全端末へ動作確認を送る</button>
    <p className="hint">家族の登録端末すべてへ「通知の動作確認」を1通ずつ送ります。家計データは変更しません。</p>
   </Panel>
  </fieldset>
  {notice&&!error&&<p role="status" className="notice notification-feedback">{notice}</p>}
  {error&&<div className="error notification-feedback" role="alert"><span>{error}</span>{!config&&<button onClick={()=>{void load()}}>再読み込み</button>}</div>}
 </div>
}
