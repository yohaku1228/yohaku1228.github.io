import { Companion, seasonalDecoration, useCompanions } from './companions'
import { useEffect, useState, type ReactNode } from 'react'
import { cloudEnabled, currentOwner, login, logout, pullLedger } from './cloud'
import { existingDeviceLedger, useLedger } from './storage'
import { today } from './finance'
import { CloudConflict } from './cloud-conflict'
import { HeaderDate, WeatherBadge } from './weather'
import { Field, form, Panel } from './ui'
import { House, Wifi, X, CircleAlert } from 'lucide-react'
import { notificationDeviceId } from './notification-device'

export function CloudGate({ children }: { children: ReactNode }) {
  const { prefs } = useCompanions()
  const birthdays = useLedger(state => state.ledger.household.members)
  const seasonal = prefs.theme !== 'standard' && prefs.characters && prefs.seasonal ? seasonalDecoration(today(), birthdays?.map(member => member.birthday) ?? []) : ''
  const [owner, setOwner] = useState<string | null | undefined>(undefined)
  const [loaded, setLoaded] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const status = useLedger(state => state.cloudStatus)
  const retry = useLedger(state => state.retryCloud)
  const save = useLedger(state => state.update)
  const [canImport, setCanImport] = useState(false)
  const [version, reload] = useState(0)
  const [showConflict, setShowConflict] = useState(false)
  const [sendingArrival, setSendingArrival] = useState(false)
  const [arrivalMessage, setArrivalMessage] = useState('')
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  async function sendArrival() {
    setSendingArrival(true)
    setArrivalMessage('')
    try {
      const response = await fetch('/api/notifications/arrival', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-MoneyFlow-Device': notificationDeviceId() },
        body: '{}',
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || '帰宅通知を送れませんでした。')
      setArrivalMessage(result.sent === result.total
        ? `帰宅通知を送信しました（${result.sent}台）。`
        : `帰宅通知の送信受付は${result.total}台中${result.sent}台です。両端末の通知設定をご確認ください。`)
    } catch (error) {
      setArrivalMessage(error instanceof Error ? error.message : '帰宅通知を送れませんでした。')
    } finally {
      setSendingArrival(false)
    }
  }
  useEffect(() => {
    if (status === 'saving') setCanImport(false)
  }, [status])

  useEffect(() => {
    if (!cloudEnabled || owner !== undefined) return
    let active = true
    void currentOwner().then(value => { if (active) setOwner(value) }).catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : '接続できませんでした。')
    })
    return () => { active = false }
  }, [owner, version])

  useEffect(() => {
    if (!cloudEnabled) return
    let active = true
    setLoaded(null)
    setCanImport(false)
    useLedger.getState().stopCloud()
    if (owner) {
      void pullLedger().then(row => {
        if (!active) return
        useLedger.getState().startCloud(owner, row)
        setCanImport(!row && useLedger.getState().cloudStatus === 'ready' && !!existingDeviceLedger())
        setLoaded(owner)
      }).catch(() => {
        if (active) setMessage('クラウドの家計を読み込めませんでした。通信と設定を確認し、再試行してください。')
      })
    }
    return () => { active = false }
  }, [owner, version])

  useEffect(() => {
    if (!owner || loaded !== owner) return
    const refresh = () => { if (!document.hidden) void useLedger.getState().refreshCloud() }
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh)
    const timer = window.setInterval(refresh, 30000)
    const exit = async () => {
      if (useLedger.getState().cloudStatus !== 'ready') { useLedger.getState().report('未保存の変更を保存してからログアウトしてください。'); return }
      try { await logout(); setOwner(null); setMessage('') } catch { useLedger.getState().report('ログアウトできませんでした。') }
    }
    window.addEventListener('moneyflow:logout', exit)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('moneyflow:logout', exit) }
  }, [owner, loaded])
  if (!cloudEnabled) return children
  if (owner && loaded === owner) return <>
    <aside className="cloud-bar">
      <button type="button" className="arrival-button" disabled={sendingArrival || !online} onClick={sendArrival}>
        <Companion id="bloom" mood="wave" fallback={<House size={16} aria-hidden="true" />} />{sendingArrival ? '送信中' : '帰宅'}
      </button>
      <div className="header-context"><div className="companion-title"><HeaderDate /><Companion id="cloud" className="companion-float" />{seasonal && <span className="seasonal-mark" aria-hidden="true">{seasonal}</span>}</div><WeatherBadge /></div>
      <span className="cloud-indicator" role="img" aria-label={!online || status === 'error' ? 'クラウド通信失敗' : status === 'saving' ? 'クラウドへ保存中' : status === 'conflict' ? '変更内容の確認が必要' : 'クラウド保存'} data-saving={status === 'saving'}>
        {status === 'conflict' && online ? <CircleAlert size={17} aria-hidden="true" /> : <Wifi size={17} aria-hidden="true" />}
        {(!online || status === 'error') && <X className="cloud-indicator-error" size={11} aria-hidden="true" />}
      </span>
      {(status === 'error' || status === 'conflict' || canImport) && <div className="cloud-state">
      {status === 'error' && <button className="quiet" onClick={retry}>保存を再試行</button>}
      {status === 'conflict' && <button className="quiet" onClick={() => setShowConflict(v => !v)}>保存内容を確認</button>}
      {canImport && <button className="quiet" disabled={status !== 'ready'} onClick={() => {
        const device = existingDeviceLedger()
        if (device && window.confirm('この端末の家計をクラウドに取り込みますか？')) {
          if (save(() => device)) setCanImport(false)
        }
      }}>この端末のデータを取り込む</button>}
      </div>}
    </aside>
    {arrivalMessage && <div className="arrival-feedback" role="status"><Companion id="bloom" mood={arrivalMessage.startsWith('帰宅通知を送信しました') ? 'wave' : 'worry'} />{arrivalMessage}<button type="button" onClick={() => setArrivalMessage('')} aria-label="帰宅通知の結果を閉じる">×</button></div>}
    {status === 'conflict' && showConflict && <CloudConflict />}
    {children}
  </>

  return <main className="wrap">
    <Panel title={owner === null ? 'MoneyFlow Managerにログイン' : '家計を読み込み中'}>
      {owner === null && <form id="moneyflow-login" method="post" autoComplete="on" onSubmit={form(async fields => {
        setLoading(true)
        setMessage('')
        try {
          setOwner(await login(String(fields.get('password') ?? '')))
        } catch (error) { setMessage(error instanceof Error ? error.message : '接続できませんでした。') }
        finally { setLoading(false) }
      })}>
        <div className="fields">
          <input type="text" name="username" autoComplete="username" defaultValue="moneyflow" aria-label="アカウント名" aria-hidden="true" tabIndex={-1} style={{ position: 'absolute', width: 1, height: 1, clipPath: 'inset(50%)' }} />
          <Field label="パスワード"><input id="moneyflow-password" name="password" type="password" autoComplete="current-password" required /></Field>
        </div>
        <button className="primary" disabled={loading}>ログイン</button>
      </form>}
      {message && <p className="notice" role="alert">{message}</p>}
      {owner !== null && message && <button className="quiet" onClick={() => { setMessage(''); reload(v => v + 1) }}>再試行</button>}
    </Panel>
  </main>
}
