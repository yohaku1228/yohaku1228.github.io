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

// Display windows for the supplied 1536 × 1024 character sheet.
const sheet = '/companions/character-sheet.png'
const portraits: Record<CompanionId, [number, number, number, number]> = {
  cloud: [672, 281, 285, 144],
  moon: [455, 205, 220, 228],
  bloom: [250, 205, 210, 235],
  ribbon: [0, 210, 246, 227],
  pudding: [937, 220, 266, 234],
  leaf: [29, 587, 226, 242],
  drop: [249, 617, 264, 223],
  sprout: [520, 656, 218, 203],
  stars: [1203, 231, 332, 269],
}
export function Companion({ id, mood = 'calm', preview = false, className = '', fallback }: {
  id: CompanionId; mood?: 'calm' | 'happy' | 'worry' | 'thinking' | 'wave'; preview?: boolean; className?: string; fallback?: ReactNode
}) {
  const { prefs } = useCompanions()
  const [broken, setBroken] = useState<string[]>([])
  if (!preview && (!prefs.characters || prefs.theme === 'standard')) return fallback ?? null
  const character = !preview && prefs.theme !== 'all' && prefs.theme !== 'standard' ? prefs.theme : id
  const customImage = prefs.assets[character]
  const image = customImage && !broken.includes(customImage) ? customImage : sheet
  const [x, y, width, height] = portraits[character]
  if (broken.includes(image)) return fallback ?? null
  const markBroken = () => setBroken(previous => [...previous, image])
  return <span className={'companion ' + className} data-mood={mood} aria-hidden="true" style={{ color: companions[character][1] }}>
    {image !== sheet ?
      <img src={image} alt="" decoding="async" loading={preview ? 'eager' : 'lazy'} onError={markBroken} /> :
      <span className="companion-portrait" style={{ aspectRatio: width + ' / ' + height, width: width >= height ? '100%' : undefined, height: height > width ? '100%' : undefined }}>
        <img src={sheet} alt="" decoding="async" loading={preview ? 'eager' : 'lazy'} onError={markBroken} style={{
          width: (1536 / width * 100) + '%',
          height: (1024 / height * 100) + '%',
          left: (-x / width * 100) + '%',
          top: (-y / height * 100) + '%',
        }} />
      </span>}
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
