import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { applyTheme, cachedTheme } from './theme'

export const companions = {
  cloud: ['シナモロール', '#7ab8da'],
  moon: ['クロミ', '#805ba6'],
  bloom: ['マイメロディ', '#d7799e'],
  ribbon: ['ハローキティ', '#ca5771'],
  pudding: ['ポムポムプリン', '#cf963d'],
  leaf: ['ポチャッコ', '#609879'],
  drop: ['ハンギョドン', '#4c9ca3'],
  sprout: ['けろけろけろっぴ', '#799e4d'],
  stars: ['リトルツインスターズ', '#8b80c5'],
} as const
export type CompanionId = keyof typeof companions
type ThemeId = 'standard' | 'all' | CompanionId
type Preferences = {
  theme: ThemeId
  characters: boolean
  motion: boolean
  amount: 'low' | 'normal' | 'high'
  feedback: boolean
  seasonal: boolean
  assets: Partial<Record<CompanionId, string>>
}
const defaults: Preferences = { theme: 'standard', characters: true, motion: true, amount: 'normal', feedback: true, seasonal: true, assets: {} }
const key = 'moneyflow:companion-theme:1'
export const companionIds = Object.keys(companions) as CompanionId[]
function read(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null')
    if (!saved || !['standard', 'all', ...companionIds].includes(saved.theme)) return defaults
    const assets: Preferences['assets'] = {}
    for (const id of companionIds) {
      const src = saved.assets?.[id]
      if (typeof src === 'string' && src.length <= 150000 && /^data:image\/(webp|png);base64,[\w+/=]+$/.test(src)) assets[id] = src
    }
    return {
      theme: saved.theme, assets,
      characters: saved.characters !== false, motion: saved.motion !== false,
      feedback: saved.feedback !== false, seasonal: saved.seasonal !== false,
      amount: ['low', 'normal', 'high'].includes(saved.amount) ? saved.amount : 'normal',
    }
  } catch { return defaults }
}
const Context = createContext<{ prefs: Preferences; update: (patch: Partial<Preferences>) => boolean }>({ prefs: defaults, update: () => false })
export const useCompanions = () => useContext(Context)
export function CompanionProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState(read)
  const [hidden, setHidden] = useState(document.hidden)
  useEffect(() => {
    const sync = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [])
  function update(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch }
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { return false }
    setPrefs(next)
    return true
  }
  useEffect(() => {
    const root = document.documentElement
    root.dataset.companion = prefs.theme
    root.dataset.companionMotion = prefs.motion && !hidden ? prefs.amount : 'off'
    root.dataset.companionFeedback = prefs.feedback ? 'on' : 'off'
  }, [prefs, hidden])
  useEffect(() => {
    applyTheme(prefs.theme === 'standard' ? cachedTheme() : prefs.theme === 'all' ? '#99679f' : companions[prefs.theme][1])
  }, [prefs.theme])
  return <Context.Provider value={{ prefs, update }}>{children}</Context.Provider>
}

const emblems: Record<CompanionId, string> = {
  cloud: '☁', moon: '☾', bloom: '✿', ribbon: '♦', pudding: '●', leaf: '❧', drop: '♦', sprout: '✦', stars: '✧',
}
const silhouettes: Record<CompanionId, string> = {
  cloud: 'M10 37c-7-9 1-17 9-14 1-13 20-15 24-3 11-3 18 7 12 16 2 12-8 19-23 19S8 49 10 37Z',
  moon: 'M18 22 14 10l12 7c4-2 9-2 13 0l11-7-4 12c8 7 10 22 3 29-8 7-27 7-34 0-8-7-6-22 3-29Z',
  bloom: 'M13 31c-9-9 0-17 8-14 1-10 18-10 20-1 11-4 18 6 11 14 8 11 1 26-19 27-17 0-29-14-20-26Z',
  ribbon: 'M10 35c1-12 9-18 22-18s21 6 22 18c1 13-8 21-22 21s-23-8-22-21Z',
  pudding: 'M13 47c2-17 5-31 19-31s17 14 19 31c-2 8-36 9-38 0Z',
  leaf: 'M19 24c-6-11 1-16 12-13 8-11 20 0 17 11 7 5 10 16 6 24-5 12-32 15-40 3-5-7-3-18 5-25Z',
  drop: 'M32 10c4 9 21 20 21 32 0 10-8 16-21 16S11 52 11 42c0-12 17-23 21-32Z',
  sprout: 'M31 18c-4-10-12-11-17-9 0 7 5 13 13 15C3 29 6 57 32 57s29-25 5-33c9-3 12-8 12-15-8-2-13 4-18 9Z',
  stars: 'M32 8 40 22l16 3-10 12 3 17-17-7-17 7 3-17L8 25l16-3 8-14Z',
}
export function Companion({ id, mood = 'calm', preview = false, className = '', fallback }: {
  id: CompanionId; mood?: 'calm' | 'happy' | 'worry' | 'thinking' | 'wave'; preview?: boolean; className?: string; fallback?: ReactNode
}) {
  const { prefs } = useCompanions()
  const [broken, setBroken] = useState('')
  if (!preview && (!prefs.characters || prefs.theme === 'standard')) return fallback ?? null
  const character = !preview && prefs.theme !== 'all' && prefs.theme !== 'standard' ? prefs.theme : id
  const image = prefs.assets[character]
  return <span className={'companion ' + className} data-mood={mood} aria-hidden="true" style={{ color: companions[character][1] }}>
    {image && image !== broken ? <img src={image} alt="" decoding="async" loading={preview ? 'eager' : 'lazy'} onError={() => setBroken(image)} /> :
      <svg viewBox="0 0 64 64" fill="none">
        <path d={silhouettes[character]} fill="#fffaf6" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/>
        <path className="companion-arm" d="m11 39-5 4m47-4 5-4" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
        <text x="32" y="29" textAnchor="middle" fill="currentColor" fontSize="12">{emblems[character]}</text>
        <path className="companion-eyes" d={mood === 'happy' ? 'M22 37q3-5 6 0m8 0q3-5 6 0' : 'M25 35v2m14-2v2'} stroke="#45384b" strokeWidth="2.4" strokeLinecap="round"/>
        <path d={mood === 'worry' ? 'M29 45q3-4 6 0' : mood === 'thinking' ? 'M31 43h2' : 'M29 42q3 5 6 0'} stroke="#45384b" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M18 42h3m22 0h3" stroke="#eea5b0" strokeWidth="2.5" strokeLinecap="round"/>
      </svg>}
    {mood === 'happy' && <span className="companion-sparkle">✦</span>}
  </span>
}
export function seasonalDecoration(date: string, birthdays: string[]) {
  const day = date.slice(5)
  if (birthdays.some(value => value && value.slice(5) === day)) return '🎂'
  if (day <= '01-07') return '🎍'
  if (day >= '02-08' && day <= '02-14') return '♡'
  if (day >= '03-01' && day <= '03-03') return '🎎'
  if (day >= '03-15' && day <= '04-30') return '🌸'
  if (day >= '07-01' && day <= '08-31') return '🐚'
  if (day >= '10-20' && day <= '10-31') return '🎃'
  if (day >= '12-15' && day <= '12-25') return '🎄'
  return ''
}
export async function prepareCompanionImage(file: File) {
  if (file.size > 6 * 1024 * 1024 || !['image/png', 'image/webp', 'image/jpeg'].includes(file.type)) throw new Error('6MB以下のPNG、WebP、JPEGを選んでください。')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(1, 192 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('画像を処理できませんでした。')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const data = canvas.toDataURL('image/webp', .83)
    if (data.length > 150000) throw new Error('画像が大きすぎます。別の画像を選んでください。')
    return data
  } finally { URL.revokeObjectURL(url) }
}
