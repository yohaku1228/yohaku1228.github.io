import { Companion, CompanionProvider, CompanionThemeHero, useCompanions } from './companions'
import { useMemo, useLayoutEffect, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeftRight, ArrowRight, BarChart3, CalendarDays, ChevronLeft, ChevronRight, CreditCard, House, Landmark, Menu, PencilLine, Plus, Settings2, Palette, Wallet, LogOut, UtensilsCrossed, Bell } from 'lucide-react'
import { Accounts, accountTitles, type AccountView } from './accounts'
import { FlyerViewerButton } from './FlyerViewerButton'
import { NotificationSettings } from './notification-settings'
import { WeatherSettings } from './weather'
import { CloudGate } from './cloud-gate'
import { cloudEnabled } from './cloud'
import { MonthlyAllocation } from './monthly-allocation'
import { ReorderList } from './reorder'
import { orderedLedger } from './order'
import { confirmSave } from './save-feedback'
import { SaveFeedback } from './save-feedback'
import { ThemeSettings } from './theme-settings'
import { StoreSettings } from './store-settings'
import { applyTheme, cacheTheme, cachedTheme, defaultTheme } from './theme'
import { DinnerCalendar } from './dinner'
import { addMonths, daysInMonth, foodWeek, monthly, monthOf, today, yen } from './finance'
import { Planning } from './planning'
import { Records } from './records'
import { CategoryDetails } from './category-details'
import { Analysis, ErrorNotice, Settings } from './settings'
import { useLedger } from './storage'
import { BudgetRow, Field, Panel, Stat, type Save } from './ui'
import type { Ledger } from './model'
import './style.css'

const navCompanions = {home: 'cloud', records: 'moon', add: 'ribbon', dinner: 'pudding', more: 'bloom'} as const
const tabs = [
  { id: 'home', name: 'ホーム', icon: House },
  { id: 'records', name: '記録', icon: PencilLine },
  { id: 'add', name: '支出を追加', icon: Plus },
  { id: 'dinner', name: '献立', icon: CalendarDays },
  { id: 'more', name: '設定', icon: Settings2 },
] as const
type View = typeof tabs[number]['id'] | 'planning' | 'fixed' | 'budget'  | 'dinner' | 'accounts' | 'analysis' | 'settings' | 'theme' | 'stores' | 'categories' | 'fixed-settings' | 'variable-settings' | 'weather' | 'notifications'
const budgetSections = [
  { id: 'planning', label: '収入' }, { id: 'fixed', label: '固定費' }, { id: 'budget', label: '変動費予算' },
] as const
const titles: Record<View, string> = {
  notifications: '通知設定', weather: '天気・地域', home: '今月の家計', planning: '予算', records: '支出の記録・履歴', fixed: '固定費', budget: '変動費予算', add: '支出を追加',
  dinner: '献立', more: '設定', accounts: '口座と振込', analysis: '家計の分析', settings: '家計の基本設定', theme: 'テーマ', stores: '店舗', categories: '支出項目', 'fixed-settings': '固定費の追加・編集', 'variable-settings': '変動費の追加・編集',
}

function Home({ data, month, go, save, editorSection, closeEditor }: {
  data: Ledger; month: string; go: (view: View) => void; save: Save; editorSection: 'planning' | 'fixed' | 'budget' | null; closeEditor: () => void
}) {
  const totals = monthly(data, month)
  const date = today()
  const current = month === monthOf(date)
  const week = foodWeek(data, month, date)
  const days = daysInMonth(month)
  const elapsed = current ? Number(date.slice(8)) : 0
  const daysLeft = week.daysLeft
  const foodBudget = totals.budget.amounts.food ?? 0
  const foodSpent = totals.categorySpend.food ?? 0
  const foodName = data.categories.find(category => category.id === 'food')?.name ?? '食費'
  const snacksName = data.categories.find(category => category.id === 'snacks')?.name ?? 'お菓子・ジュース'
  const dayGuide = week.daily
  const hasIncome = data.incomes.some(income => monthOf(income.date) === month)
  const foodAlert = foodBudget > 0 && foodSpent > foodBudget ? `${foodName}が予算を ${yen(foodSpent - foodBudget)} 超えています。`
    : foodBudget > 0 && foodSpent === foodBudget ? foodName + 'が今月の予算に達しました。'
    : foodBudget > 0 && foodSpent / foodBudget >= 0.8 ? foodName + 'は予算の80％以上を使っています。'
    : current && foodBudget > 0 && foodSpent > foodBudget * elapsed / days * 1.15 ? foodName + 'が月の日数に対して早めのペースです。' : ''
  return <div className="stack">
    <CompanionThemeHero />
    <section className="focus-budgets" aria-label="よく使う予算">
      {([{ id: 'food', label: foodName }, { id: 'snacks', label: snacksName }]).map(({ id, label }) => {
        const budget = totals.budget.amounts[id] ?? 0
        const spent = totals.categorySpend[id] ?? 0
        return <article className={id === 'food' ? 'focus-budget focus-food' : 'focus-budget'} key={id}>
          <h2 className="companion-title">{label}<Companion id={id === 'snacks' ? 'bloom' : budget > 0 && spent > budget ? 'moon' : 'pudding'} mood={budget <= 0 ? 'calm' : spent >= budget * .8 ? 'worry' : 'happy'} /></h2>
          <strong>{budget ? yen(budget - spent) : '予算未設定'}</strong>
          <p>{budget > 0 && (spent > budget ? 'マイナスは予算超過' : '今月の残り')}</p>
          <p className="focus-amounts"><span>予算 {yen(budget)}</span><span>使用 {yen(spent)}</span></p>
          {budget > 0 && <progress max={budget} value={Math.max(0, Math.min(budget, spent))} aria-label={label + 'の消化率'} />}
        </article>
      })}
    </section>
    {foodAlert && <p className="notice" role="status">{foodAlert}</p>}

    {current && foodBudget > 0 && <Panel title="食費の目安">
      <Stat label="1日あたりの食費の目安" value={dayGuide} detail={`月の残り予算 ÷ 今日を含む残り${daysLeft}日`} />
      <div className="weekly-food" aria-label="今週の食費">
        <div className="weekly-heading"><b>今週の残り食費目安</b><small>{week.startDate.slice(5).replace('-', '/')}〜{week.endDate.slice(5).replace('-', '/')}</small></div>
        <strong className={'companion-title ' + (week.remaining < 0 ? 'negative' : '')}>{yen(week.remaining)}<Companion id="sprout" mood={week.remaining <= week.allocated * .2 ? 'worry' : 'happy'} /></strong>
        <progress max={Math.max(1, week.allocated)} value={Math.max(0, Math.min(week.allocated, week.spent))} aria-label="今週の食費使用率" />
        <div className="weekly-usage"><small>使用率 {week.allocated > 0 ? Math.max(0, Math.round(week.spent / week.allocated * 1000) / 10) + '％' : '—'}</small><small>{week.remaining < 0 ? '週間目安を超過' : '使わなかった分は残ります'}</small></div>
        <div className="weekly-totals"><span>今週の目安<b>{yen(week.allocated)}</b></span><span>今週使用した食費<b>{yen(week.spent)}</b></span></div>
        {foodBudget - foodSpent < 0 && <p className="hint negative">月の食費予算も超えています。予算・支出をご確認ください。</p>}
      </div>
    </Panel>}
    <Panel title="今月の変動費"><Companion id="moon" className="companion-panel-mark" />
      <div className="stats"><Stat label="変動費の予算" value={totals.allocated || null} /><Stat label="使用した金額" value={totals.spent} /><Stat label="変動費予算の残り" value={totals.allocated ? totals.remaining : null} /></div>
      <div className="variable-breakdown"><ReorderList items={data.categories.filter(c => totals.budget.amounts[c.id] || totals.categorySpend[c.id])} id={c => c.id} label={c => c.name} onReorder={items => confirmSave(save, old => ({ ...old, listOrder: { ...old.listOrder, categories: [...items.map(c => c.id), ...old.categories.filter(c => !items.some(i => i.id === c.id)).map(c => c.id)] } }))} render={c => <CategoryDetails key={month + c.id} data={data} month={month} category={c} cap={totals.budget.amounts[c.id] ?? 0} used={totals.categorySpend[c.id] ?? 0} />} /></div>
      {!totals.allocated && !totals.spent && <p className="empty">予算を設定すると、カテゴリー別の残額が表示されます。</p>}
      <button className="quiet" onClick={() => go('budget')}>変動費予算を編集 <ArrowRight size={16} /></button>
    </Panel>
    <MonthlyAllocation home key={'allocation:' + month} data={data} month={month} save={save} openIncome={() => go('planning')} openFixed={() => go('fixed')} openRecords={() => go('records')} />
    {editorSection && <section id="home-budget-editor" className="stack home-budget-editor" aria-label="家計の入力・編集">
      <div className="home-editor-heading"><h2>{budgetSections.find(item => item.id === editorSection)?.label}を編集</h2><button className="quiet" onClick={closeEditor}>閉じる</button></div>
      <Planning key={month + editorSection} data={data} month={month} save={save} section={editorSection === 'planning' ? 'income' : editorSection} openBudget={() => go('budget')} />
    </section>}
  </div>
}

function App() {
  const { prefs } = useCompanions()
  const rawData = useLedger(s => s.ledger)
  const data = useMemo(() => orderedLedger(rawData), [rawData])
  const save = useLedger(s => s.update)
  const saving = useLedger(s => s.cloudStatus === 'saving')
  useLayoutEffect(() => { const color = data.themeColor ?? defaultTheme; cacheTheme(color); if (prefs.theme === 'standard') applyTheme(color) }, [data.themeColor, prefs.theme])
  const [month, setMonth] = useState(() => monthOf(today()))
  const [view, setView] = useState<View>(() => { const target = new URLSearchParams(location.search).get('view'); return target === 'records' || target === 'dinner' ? target : 'home' })
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const handle = (event: MessageEvent) => { if (event.data?.type === 'notification-navigation' && ['home','records','dinner'].includes(event.data.view)) { setView(event.data.view); window.scrollTo(0,0) } }
    navigator.serviceWorker.addEventListener('message',handle); return () => navigator.serviceWorker.removeEventListener('message',handle)
  }, [])
  const [editorSection, setEditorSection] = useState<'planning' | 'fixed' | 'budget' | null>(null)
  const [accountMode, setAccountMode] = useState<AccountView>('payments')
  const [editing, setEditing] = useState<string | null>(null)
  function go(next: View) {
    if (next === 'planning' || next === 'fixed' || next === 'budget') {
      setEditorSection(next)
      setView('home')
      requestAnimationFrame(() => document.getElementById('home-budget-editor')?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
      return
    }
    setEditorSection(null)
    if (next === 'records' || next === 'add') setEditing(null)
    setView(next)
    window.scrollTo(0, 0)
  }
  function openAccount(mode: AccountView) {
    setAccountMode(mode)
    go('accounts')
  }
  const nav = tabs.some(t => t.id === view) ? view : 'more'
  return <>
    <header className="top"><div className="top-inner"><FlyerViewerButton compact /><div className="month header-month"><button aria-label="前の月" disabled={month <= '2000-01'} onClick={() => { setEditing(null); setMonth(addMonths(month, -1)) }}><ChevronLeft size={19} /></button><label className="month-label"><span aria-hidden="true">{month.slice(0, 4)}年{Number(month.slice(5))}月</span><input aria-label="表示する月" type="month" min="2000-01" max="2099-12" value={month} onChange={e => {
          if (/^20\d{2}-(0[1-9]|1[0-2])$/.test(e.target.value)) { setEditing(null); setMonth(e.target.value) }
        }} /></label><button aria-label="次の月" disabled={month >= '2099-12'} onClick={() => { setEditing(null); setMonth(addMonths(month, 1)) }}><ChevronRight size={19} /></button></div></div></header>
    <SaveFeedback />
    <main className="wrap" aria-busy={saving}><fieldset className="save-scope" disabled={saving}>
      {view !== 'home' && view !== 'records' && view !== 'dinner' && <div className="page-head">
        <h1>{view === 'accounts' ? accountTitles[accountMode] : titles[view]}</h1>

      </div>}
      <ErrorNotice />
      {view === 'home' && <Home key={month} data={data} month={month} go={go} save={save} editorSection={editorSection} closeEditor={() => setEditorSection(null)} />}
      {(view === 'records' || view === 'add') && <Records key={view + month} mode={view === 'add' ? 'add' : 'history'} data={data}
        month={month} save={save} editing={editing} setEditing={setEditing} setMonth={setMonth} onClose={() => go('home')} />}
      {view === 'dinner' && <DinnerCalendar key={month} data={data} month={month} save={save} />}
      {view === 'accounts' && <Accounts key={accountMode} data={data} month={month} save={save} mode={accountMode} openIncome={() => go('planning')} openFixed={() => go('fixed')} openRecords={() => go('records')} />}
      {view === 'fixed-settings' && <Planning key={month} data={data} month={month} save={save} section="fixed" openBudget={() => go('variable-settings')} />}
      {view === 'variable-settings' && <div className="stack"><Settings data={data} save={save} section="categories" /><Planning key={month} data={data} month={month} save={save} section="budget" /></div>}
      {view === 'analysis' && <Analysis data={data} month={month} />}
      {view === 'stores' && <StoreSettings data={data} save={save} />}
      {view === 'categories' && <Settings data={data} save={save} section="categories" />}
      {view === 'weather' && <WeatherSettings />}
      {view === 'theme' && <ThemeSettings data={data} save={save} />}
      {view === 'notifications' && <NotificationSettings />}
      {view === 'settings' && <Settings data={data} save={save} section="household" />}
      {view === 'more' && <div className="stack">
        {[
          { title: '引落・口座', items: [
            { icon: ArrowLeftRight, label: accountTitles.payments, detail: '今月の支払い合計・支払未確認額', open: () => openAccount('payments') },
            { icon: CreditCard, label: 'カード・引落口座', detail: '楽天・イオンなどの引落口座を変更', open: () => openAccount('setup') },
            { icon: Landmark, label: accountTitles.year, detail: 'ボーナス・児童手当・積立', open: () => openAccount('year') },
          ] },
          { title: '支出の設定', items: [
            { icon: House, label: '店舗', detail: '店舗の追加・名前の変更・候補から削除', open: () => go('stores') },
            { icon: CreditCard, label: '固定費', detail: '項目・月額・支払方法の追加と変更', open: () => go('fixed-settings') },
            { icon: PencilLine, label: '変動費', detail: '項目名・追加・予算の変更', open: () => go('variable-settings') },
          ] },

          { title: 'その他', items: [
            { icon: Bell, label: '通知設定', detail: 'この端末の受信・通知内容・朝の時間', open: () => go('notifications') },
            { icon: UtensilsCrossed, label: '家族のメニュー帳', detail: '山形・天童のお店とメニュー', open: () => { window.open('https://family-menu-yamagata.pages.dev/', '_blank', 'noopener,noreferrer') } },
            { icon: Landmark, label: '天気・地域', detail: '現在地・手動で地域を設定', open: () => go('weather') },
            { icon: Palette, label: 'テーマ', detail: 'サイトのカラーを変更', open: () => go('theme') },
            { icon: Settings2, label: '家計の基本設定', detail: '人数・年齢・誕生日・食べる量', open: () => go('settings') },
            { icon: BarChart3, label: '家計の分析', detail: '支出の推移・貯蓄の見通し', open: () => go('analysis') },
            { icon: LogOut, label: 'ログアウト', detail: 'この端末からログアウト', open: () => { if (window.confirm('ログアウトしますか？')) window.dispatchEvent(new Event('moneyflow:logout')) } },
          ] },
        ].map(group => <section className="menu-section" key={group.title}>
          <h2>{group.title}</h2>
          <div className="menu-grid">
            {group.items.map(({ icon: Icon, label, detail, open }) => <button key={label} onClick={open}>
              <span className="menu-icon"><Icon size={22} aria-hidden="true" /></span>
              <span><strong>{label}</strong><small>{detail}</small></span>
              <ChevronRight size={17} className="menu-chevron" aria-hidden="true" />
            </button>)}
          </div>
        </section>)}
      </div>}
    </fieldset></main>
    <nav className="nav" aria-label="メインメニュー"><div>{tabs.map(({ id, name, icon: Icon }) => (
      <button key={id} className={id === 'add' ? 'nav-primary' : undefined} aria-current={nav === id ? 'page' : undefined}
        onClick={() => go(id)}>
        <Companion id={navCompanions[id]} mood={nav === id ? 'happy' : 'calm'} fallback={<Icon size={id === 'add' ? 27 : 22} strokeWidth={nav === id ? 2.25 : 1.8} aria-hidden="true" />} /><span>{name}</span>
      </button>
    ))}</div></nav>
  </>
}

applyTheme(cachedTheme())

createRoot(document.getElementById('root')!).render(<CompanionProvider><CloudGate><App /></CloudGate></CompanionProvider>)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(error => {
    console.warn('オフライン準備ができませんでした。', error)
  })
}
