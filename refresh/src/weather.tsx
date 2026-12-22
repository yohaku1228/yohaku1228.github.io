import { Companion } from './companions'
import { useEffect, useState } from 'react'
import { Sun, Cloud, CloudSun, CloudRain, CloudSnow, CloudLightning, CloudFog, ArrowRight, MapPin } from 'lucide-react'
import { Panel, Field } from './ui'
type Area = { lat: number; lon: number; label: string; gps?: boolean }
type Forecast = { date: string; min: number; max: number; icon: string; nextIcon: string | null; text: string; place: string }
const icons = { sun: Sun, cloud: Cloud, 'cloud-sun': CloudSun, rain: CloudRain, snow: CloudSnow, storm: CloudLightning, fog: CloudFog }
const key = 'moneyflow:weather-area'
export function HeaderDate() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const update = () => setNow(new Date())
    const timer = window.setInterval(update, 60000)
    window.addEventListener('focus', update); document.addEventListener('visibilitychange', update)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update) }
  }, [])
  const options = { timeZone: 'Asia/Tokyo' }
  return <time className="header-date" dateTime={now.toLocaleDateString('sv-SE', options)} aria-label={now.toLocaleDateString('ja-JP', { ...options, dateStyle: 'full' })}>
    <strong>{now.toLocaleDateString('ja-JP', { ...options, month: 'numeric', day: 'numeric' })}</strong>
    <span>{now.toLocaleDateString('ja-JP', { ...options, weekday: 'short' })}</span>
  </time>
}
function area(): Area | null { try { const value = JSON.parse(localStorage.getItem(key) ?? 'null'); return value && Number.isFinite(value.lat) && Number.isFinite(value.lon) ? value : null } catch { return null } }
function choose(value: Area) { localStorage.setItem(key, JSON.stringify(value)); window.dispatchEvent(new Event('moneyflow:weather-area')) }
async function gps() {
  if (!navigator.geolocation) throw Error('この端末では位置情報を利用できません。地域を手動で設定してください。')
  const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 12000, maximumAge: 300000, enableHighAccuracy: false }))
  choose({ lat: Math.round(position.coords.latitude * 100) / 100, lon: Math.round(position.coords.longitude * 100) / 100, label: '現在地付近', gps: true })
}
export function WeatherBadge() {
  const [selected, setSelected] = useState(area), [forecast, setForecast] = useState<Forecast | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { const change = () => setSelected(area()); window.addEventListener('moneyflow:weather-area', change); return () => window.removeEventListener('moneyflow:weather-area', change) }, [])
  useEffect(() => {
    if (!selected) return
    let active = true
    setForecast(null)
    const update = async () => {
      setBusy(true)
      try { const response = await fetch(`/api/weather?lat=${selected.lat}&lon=${selected.lon}`, { signal: AbortSignal.timeout(20000) }); const data = await response.json(); if (!response.ok || data.date !== new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })) throw Error(data.error ?? '古い予報です'); if (active) { setForecast(data); setError('') } }
      catch { if (active) { setError('天気の更新に失敗。タップで再試行'); setForecast(previous => previous?.date === new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }) ? previous : null) } }
      finally { if (active) setBusy(false) }
    }
    void update(); const timer = window.setInterval(() => { if (!document.hidden) void update() }, 600000)
    const focus = () => { if (!document.hidden) void update() }; window.addEventListener('focus', focus)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', focus) }
  }, [selected])
  const Icon = icons[forecast?.icon as keyof typeof icons] ?? Cloud, Next = icons[forecast?.nextIcon as keyof typeof icons]
  return <button className="weather-badge" onClick={async () => { setBusy(true); try { if (selected && error) setSelected({ ...selected }); else await gps() } catch { setError('位置情報を許可するか、設定の「天気・地域」で地域を選んでください。') } finally { setBusy(false) } }} aria-label="現在地の天気を更新">
    {forecast ? <>
      <span className="weather-place">{selected?.gps ? forecast.place : selected?.label}</span>
      <span className="weather-detail"><Companion id={forecast.icon === 'rain' || forecast.icon === 'snow' ? 'drop' : 'cloud'} mood={forecast.icon === 'storm' ? 'worry' : 'calm'} /><Icon size={15} />{Next && <><ArrowRight size={10} /><Next size={15} /></>}<span className="sr-only">{forecast.text}</span></span>
      <small className="weather-temperatures"><span className="sr-only">最低 </span>{forecast.min}° <span aria-hidden="true">/</span> <span className="sr-only">最高 </span><b>{forecast.max}°</b></small>
    </> : <span className="weather-prompt"><MapPin size={14} />{busy ? '天気を確認中…' : '天気を表示'}</span>}
    {error && <small className="weather-error">{error}</small>}
  </button>
}
export function WeatherSettings() {
  const [query, setQuery] = useState(''), [results, setResults] = useState<Area[]>([]), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false)
  return <Panel title="天気・地域"><button className="primary" disabled={busy} onClick={async () => { setBusy(true); try { await gps(); setNotice('現在地を設定しました。') } catch { setNotice('位置情報を取得できません。地域名で検索できます。') } finally { setBusy(false) } }}>現在地から設定</button>
    <form onSubmit={async event => { event.preventDefault(); setBusy(true); try { const response = await fetch('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(query.replace(/[市町村]$/, '')) + '&count=8&language=ja&countryCode=JP', { signal: AbortSignal.timeout(10000) }); if (!response.ok) throw Error(); const data = await response.json(); const rows = (data.results ?? []).map((row: any) => ({ lat: row.latitude, lon: row.longitude, label: [row.admin1, row.name].filter(Boolean).join(' ') })); setResults(rows); setNotice(rows.length ? '地域を選んでください。' : '地域が見つかりません。市名や郵便番号で検索してください。') } catch { setNotice('検索できませんでした。再試行してください。') } finally { setBusy(false) } }}>
      <Field label="地域名・郵便番号"><input value={query} onChange={event => setQuery(event.target.value)} placeholder="天童市 または 9940042" required minLength={2} maxLength={80} /></Field><button className="quiet" disabled={busy}>検索</button>
    </form><div className="stack">{results.map(row => <button className="quiet" key={row.lat + ':' + row.lon} onClick={() => { choose(row); setNotice(row.label + 'を設定しました。'); setResults([]) }}>{row.label}</button>)}</div>{notice && <p role="status" className="hint">{notice}</p>}
    <p className="hint">地域はこの端末に保存します。位置情報を取得するのは操作したときだけです。</p><p className="hint">予報：<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>（CC BY 4.0）／地名：国土地理院。天気の変化は午前・午後の予報から表示します。</p>
  </Panel>
}
