import { useState } from 'react'
import { addMonths, activeFixed, annualSummary, monthly, sum, yen } from './finance'
import type { FamilyMember, Ledger, Month } from './model'
import { confirmSave } from './save-feedback'
import { useLedger } from './storage'
import { Amount, BudgetRow, Field, form, num, Panel, Stat, str, uid, type Save } from './ui'

export function Settings({ data, save, section = 'all' }: { data: Ledger; save: Save; section?: 'all' | 'categories' | 'household' }) {
  const [editing, edit] = useState<string | null>(null)
  const category = data.categories.find(c => c.id === editing)
  return <div className="stack">
    {section !== 'household' && <Panel title="支出項目の名前・色">
      <ul className="rows">{data.categories.map(c => <li key={c.id}><b className="category"><i style={{ background: c.color }} />{c.name}</b><button className="quiet" onClick={() => edit(c.id)}>編集</button></li>)}</ul>
      <form key={category?.id ?? data.categories.length} onSubmit={form(fields => {
        const item = { id: category?.id ?? uid(), name: str(fields, 'name'), color: str(fields, 'color'), allowance: category?.allowance }
        if (save(old => ({ ...old, categories: category ? old.categories.map(c => c.id === item.id ? item : c) : [...old.categories, item] }))) edit(null)
      })}>
        <div className="fields"><Field label="支出項目名"><input name="name" defaultValue={category?.name} maxLength={100} required /></Field>
          <Field label="表示色"><input name="color" type="color" defaultValue={category?.color ?? '#287b51'} /></Field></div>
        <div className="actions"><button className="primary">{category ? '項目を更新' : '項目を追加'}</button>{category && <button type="button" className="quiet" onClick={() => edit(null)}>取消</button>}</div>
      </form>
    </Panel>}
    {section !== 'categories' && <Panel title="家計の基本設定">
      <FamilySettings data={data} save={save} />
      <p className="hint">iPhoneのSafariで共有 → ホーム画面に追加を選びます。「ウェブアプリとして開く」が表示されたらオンにします。初回はオンラインで開いてください。</p>
    </Panel>}
  </div>
}

export function Analysis({ data, month }: { data: Ledger; month: Month }) {
  const totals = monthly(data, month)
  const previous = monthly(data, addMonths(month, -1))
  const year = Number(month.slice(0, 4))
  const annual = annualSummary(data, year)
  const periods = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5)).map(m => ({ month: m, spent: monthly(data, m).spent }))
  const max = Math.max(1, ...periods.map(p => p.spent))
  const loans = data.fixed.filter(f => f.endMonth && f.endMonth >= month).sort((a, b) => a.endMonth!.localeCompare(b.endMonth!))
  const monthNumber = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5))
  return <div className="stack">
    <div className="stats"><Stat label="生活費 前月比" value={totals.spent - previous.spent} /><Stat label="貯蓄実績（純額）" value={totals.savingsActual} /><Stat label="サブ口座 年間黒字見込み" value={annual.surplus} /></div>
    <Panel title="生活費の推移" description="購入月で集計。カード引落と口座移動は含めません。">
      <div className="bars">{periods.map(period => <div key={period.month}><span>{period.month.slice(5)}月</span><meter min="0" max={max} value={Math.max(0, period.spent)} aria-label={period.month + 'の生活費'} /><Amount value={period.spent} /></div>)}</div>
    </Panel>
    <Panel title="カテゴリー別">
      {data.categories.map(c => <BudgetRow key={c.id} category={c} cap={totals.budget.amounts[c.id] ?? 0} used={totals.categorySpend[c.id] ?? 0} />)}
    </Panel>
    <Panel title="完済後の家計シミュレーション" description="選択月の収入と予算を基準に、各費用が終了した翌月の予定黒字を計算します。">
      <ul className="rows">{loans.map(item => {
        const after = addMonths(item.endMonth!, 1)
        const surplus = totals.income - totals.allocated - sum(activeFixed(data, after).map(f => f.amount))
        return <li key={item.id}><span><b>{item.name} 完済後</b><small>{after}から ・ 完済まで {monthNumber(item.endMonth!) - monthNumber(month)}か月</small></span><Amount value={surplus} /></li>
      })}
      {data.milestones.filter(m => m.annualBudgetId).map(m => {
        const cost = annual.plans.find(p => p.id === m.annualBudgetId && p.kind !== 'income')?.amount ?? 0
        return <li key={m.id}><span><b>{m.label}後の年間黒字</b><small>終了時期は年間計画で調整できます</small></span><Amount value={annual.surplus + cost} /></li>
      })}</ul>
      {loans.length === 0 && !data.milestones.some(m => m.annualBudgetId) && <p className="empty">固定費に終了月を設定すると、ここに表示されます。</p>}
    </Panel>
  </div>
}

export function ErrorNotice() {
  const error = useLedger(s => s.error)
  const report = useLedger(s => s.report)
  return error ? <div className="error" role="alert"><span>{error}</span><button className="quiet" onClick={() => report('')}>閉じる</button></div> : null
}

function FamilySettings({ data, save }: { data: Ledger; save: Save }) {
 const blank = (i: number): FamilyMember => ({ id: uid(), label: i === 0 ? 'パパ' : i === 1 ? 'ママ' : '子ども' + (i - 1), age: null, birthday: '', gender: '', appetite: 'normal' })
 const [members, setMembers] = useState<FamilyMember[]>(() => data.household.members ?? Array.from({length:data.household.size},(_,i)=>blank(i)))
 const [busy,setBusy] = useState(false), [message,setMessage] = useState('')
 const update = (index:number,patch:Partial<FamilyMember>)=>setMembers(rows=>rows.map((row,i)=>i===index?{...row,...patch}:row))
 return <form onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setMessage('保存中…');const ok=await confirmSave(save,old=>({...old,household:{...old.household,size:members.length,members}}));setMessage(ok?'クラウドに保存しました':'保存できませんでした。入力内容は残しています。');setBusy(false)}}><fieldset disabled={busy} className="family-fields">
 <Field label="家族の人数"><input type="number" min="1" max="30" required value={members.length} onChange={e=>{const size=Number(e.target.value);if(Number.isInteger(size)&&size>=1&&size<=30)setMembers(rows=>Array.from({length:size},(_,i)=>rows[i]??blank(i)))}} /></Field>
 {members.map((m,i)=><fieldset className="family-member" key={m.id}><legend>{i+1}人目</legend><div className="fields">
 <Field label="呼び名"><input value={m.label} maxLength={40} onChange={e=>update(i,{label:e.target.value})} /></Field>
 <Field label="性別"><select value={m.gender} onChange={e=>update(i,{gender:e.target.value as FamilyMember['gender']})}><option value="">未設定</option><option value="male">男性</option><option value="female">女性</option><option value="other">その他</option></select></Field>
 <Field label="誕生日（任意）"><input type="date" min="1900-01-01" max={new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'})} value={m.birthday} onChange={e=>update(i,{birthday:e.target.value})} /></Field>
 {!m.birthday&&<Field label="年齢（誕生日なしでも入力可）"><input type="number" min="0" max="120" value={m.age??''} onChange={e=>update(i,{age:e.target.value===''?null:Number(e.target.value)})} /></Field>}
 <Field label="食べる量"><select value={m.appetite} onChange={e=>update(i,{appetite:e.target.value as FamilyMember['appetite']})}><option value="small">少なめ</option><option value="normal">ふつう</option><option value="large">多め</option></select></Field>
 </div></fieldset>)}<p className="hint">誕生日から年齢を自動計算します。献立AIには人数・年齢・性別・食べる量を伝え、材料の分量に反映します。</p><button className="primary">{busy?'保存中…':'家族情報を保存'}</button><p role="status">{message}</p></fieldset></form>
}
