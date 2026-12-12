import { useEffect, useRef, useState } from 'react'
import { Camera, ChevronDown, ImagePlus, RotateCw } from 'lucide-react'
type Result={date:string|null;store:string|null;amount:number|null;memo:string;warning:string}
export function matchReceiptStore(value:string,stores:string[]) {
 const normalize=(s:string)=>s.normalize('NFKC').replace(/[\s・･ーｰ]/g,'').toLowerCase()
 const key=normalize(value), exact=stores.find(s=>normalize(s)===key)
 if(exact)return exact
 const matches=stores.filter(s=>key.includes(normalize(s)))
 return matches.length===1?matches[0]:null
}
async function prepareImage(file:File,rotation:number):Promise<string> {
 if(file.size>20000000)throw Error('画像は20MB以内で選んでください。')
 const url=URL.createObjectURL(file)
 try{
  const img=new Image();img.src=url;await img.decode()
  const portrait=rotation%180!==0,w=portrait?img.naturalHeight:img.naturalWidth,h=portrait?img.naturalWidth:img.naturalHeight
  const ratio=Math.min(1,2000/Math.max(w,h)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(w*ratio));canvas.height=Math.max(1,Math.round(h*ratio))
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('画像を準備できません。')
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(img,-img.naturalWidth*ratio/2,-img.naturalHeight*ratio/2,img.naturalWidth*ratio,img.naturalHeight*ratio)
  let data=canvas.toDataURL('image/jpeg',.88);if(data.length>1900000)data=canvas.toDataURL('image/jpeg',.65)
  if(data.length>1900000)throw Error('画像が大きすぎます。レシート部分だけを撮り直してください。')
  return data
 }finally{URL.revokeObjectURL(url)}
}
export function ReceiptAssist({onStore}:{onStore:(value:string)=>void}) {
 const root=useRef<HTMLDivElement>(null),lock=useRef(false),[file,setFile]=useState<File|null>(null),[rotation,setRotation]=useState(0),[busy,setBusy]=useState(false),[result,setResult]=useState<Result|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [preview,setPreview]=useState('')
 useEffect(()=>{if(!file){setPreview('');return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file])
 const [apply,setApply]=useState({date:true,store:true,amount:true,memo:true})
 async function read(){if(!file||lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('画像を準備して読み取り中…');setResult(null)
  try{const image=await prepareImage(file,rotation);const response=await fetch('/api/receipt-assist',{method:'POST',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(65000),headers:{'Content-Type':'application/json'},body:JSON.stringify({image})});const value=await response.json();if(!response.ok)throw Error(value.error||'読み取れませんでした。');setResult(value);setApply({date:!!value.date,store:!!value.store,amount:value.amount!==null,memo:!!value.memo});setNotice('読み取った候補です。必要な項目だけフォームに反映してください。まだ登録されません。')}
  catch(e){setError(e instanceof Error?e.message:'画像を開けません。JPEGで撮り直すか手入力してください。');setNotice('入力済みの内容は変更していません。')}
  finally{setBusy(false);lock.current=false}
 }
 function reflect(){if(!result)return;const form=root.current?.closest('form');if(!form)return
  const values=[['date',result.date],['amount',result.amount===null?null:String(result.amount)],['memo',result.memo]] as const
  const occupied=values.filter(([key,value])=>apply[key]&&value!==null&&String((form.elements.namedItem(key) as HTMLInputElement)?.value||'')!==''&&String((form.elements.namedItem(key) as HTMLInputElement)?.value)!==value).map(([key])=>({date:'利用日',amount:'金額',memo:'メモ'}[key]))
  if(apply.store&&result.store)occupied.push('店舗')
  if(occupied.length&&!window.confirm(`${[...new Set(occupied)].join('・')}を読み取り候補に置き換えますか？カテゴリーと支払方法は変更しません。`))return
  for(const[key,value]of values){if(!apply[key]||value===null)continue;const input=form.elements.namedItem(key) as HTMLInputElement|HTMLTextAreaElement|null;if(input)input.value=value}
  if(apply.store&&result.store)onStore(result.store)
  setNotice('フォームに仮入力しました。金額・日付・店舗を確認・修正し、下の「支出を保存」で登録してください。')
 }
 return <div className="receipt-assist" ref={root}>
  <details><summary><span className="receipt-entry-icon"><Camera size={24} strokeWidth={1.7}/></span><span className="receipt-entry-copy"><span className="receipt-entry-title">レシートから入力補助<span className="receipt-entry-badge">AI</span></span><span className="receipt-entry-description">撮影・写真から、金額や店舗を入力</span></span><ChevronDown className="receipt-entry-chevron" size={18}/></summary>
   <p className="hint">画像をCloudflare Workers AIへ送り、日付・店舗・カード支払額・商品名を読み取ります。画像は保存しません。カテゴリーはご自身で選んでください。</p>
   <div className="actions"><label className="receipt-pick"><Camera size={18}/>撮影<input type="file" accept="image/*" capture="environment" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);setRotation(0);setResult(null);setNotice('');setError('');e.target.value=''}}/></label><label className="receipt-pick"><ImagePlus size={18}/>写真を選ぶ<input type="file" accept="image/*" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);setRotation(0);setResult(null);setNotice('');setError('');e.target.value=''}}/></label></div>
   {file&&<><div className="receipt-image-preview">{preview&&<img src={preview} alt="選択したレシート" style={{transform:`rotate(${rotation}deg)`}} />}</div><p className="hint">{file.name} ／ 回転 {rotation}°</p><div className="actions"><button type="button" className="quiet" disabled={busy} onClick={()=>setRotation(r=>(r+90)%360)}><RotateCw size={16}/>90°回転</button><button type="button" className="primary" disabled={busy} onClick={()=>{void read()}}>{busy?'読み取り中…':'AIで読み取る'}</button></div></>}
   {result&&<div className="receipt-candidates"><b>読み取り候補</b>{([['date','利用日',result.date],['store','店舗名',result.store],['amount','カード支払額',result.amount===null?null:result.amount.toLocaleString()+'円'],['memo','商品名→メモ',result.memo]] as const).map(([key,label,value])=><label key={key} className="check"><input type="checkbox" checked={apply[key]} disabled={value===null||value===''} onChange={e=>setApply(old=>({...old,[key]:e.target.checked}))}/><span><small>{label}</small><span>{value??'判断できません。手入力してください。'}</span></span></label>)}<p className="hint">{result.warning}</p><button type="button" className="quiet" onClick={reflect}>選んだ項目をフォームに仮入力</button></div>}
   {notice&&<p className="hint" role="status">{notice}</p>}{error&&<p className="error" role="alert">{error} 手入力はそのまま使えます。</p>}
  </details>
 </div>
}
