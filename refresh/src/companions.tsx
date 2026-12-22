import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react'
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

type MovingPart = { shape: string; hinge: string; movement: 'lift' | 'dip' | 'wave' | 'bounce' }
const parts: Record<CompanionId, MovingPart[]> = {
  cloud: [
    { shape: '0,29 36,29 31,41 28,50 32,64 0,66', hinge: '32px 42px', movement: 'lift' },
    { shape: '66,29 100,31 100,67 69,66 70,52 68,41', hinge: '68px 43px', movement: 'dip' },
  ],
  moon: [{ shape: '61,66 70,55 77,52 84,55 87,67 69,72', hinge: '64px 67px', movement: 'wave' }],
  bloom: [{ shape: '58,71 60,63 65,56 75,54 76,68 67,74 60,74', hinge: '60px 71px', movement: 'wave' }],
  ribbon: [{ shape: '61,64 59,55 65,49 71,45 79,46 83,52 80,60 69,65 63,68', hinge: '62px 64px', movement: 'wave' }],
  pudding: [{ shape: '30,22 27,6 69,6 69,25 59,28 39,28', hinge: '48px 25px', movement: 'wave' }],
  leaf: [{ shape: '64,0 79,0 81,20 74,30 70,33 64,30 65,25', hinge: '69px 29px', movement: 'lift' }],
  drop: [
    { shape: '7,35 23,35 24,44 26,52 28,61 8,65', hinge: '24px 48px', movement: 'lift' },
    { shape: '75,36 90,36 93,58 74,64 69,61 73,52', hinge: '74px 48px', movement: 'dip' },
  ],
  sprout: [{ shape: '59,58 65,53 69,47 73,47 79,48 80,59 73,63 63,66', hinge: '62px 62px', movement: 'wave' }],
  stars: [{ shape: '73,34 77,32 79,34 81,36 80,40 76,40 72,39', hinge: '76px 36px', movement: 'bounce' }],
}

function AnimatedPortrait({ image, character }: { image: string; character: CompanionId }) {
  const id = useId()
  const pieces = parts[character]
  return <svg className="companion-rig" viewBox="0 0 100 100" focusable="false">
    <defs>
      <mask id={id + '-body'} x="0" y="0" width="100" height="100" maskUnits="userSpaceOnUse">
        <rect width="100" height="100" fill="white" />
        {pieces.map(piece => <polygon key={piece.shape} points={piece.shape} fill="black" />)}
      </mask>
      {pieces.map((piece, index) => <clipPath key={piece.shape} id={id + '-part-' + index}><polygon points={piece.shape} /></clipPath>)}
      <image id={id + '-image'} href={image} width="100" height="100" />
    </defs>
    <use href={'#' + id + '-image'} mask={`url(#${id}-body)`} />
    {pieces.map((piece, index) => <g key={piece.shape} className="companion-piece" data-movement={piece.movement} style={{ transformOrigin: piece.hinge }}>
      <use href={'#' + id + '-image'} clipPath={`url(#${id}-part-${index})`} />
    </g>)}
  </svg>
}
const themeMarks: Record<CompanionId, string> = {
  cloud: '☁', moon: '☾', bloom: '✿', ribbon: '♥', pudding: '✦', leaf: '❋', drop: '◌', sprout: '✧', stars: '✦',
}
export function CompanionThemeHero() {
  const { prefs } = useCompanions()
  if (!prefs.characters || prefs.theme === 'standard' || prefs.theme === 'all') return null
  const id = prefs.theme
  return <div className="companion-theme-hero" data-lead={id}>
    <span className="companion-hero-marks" aria-hidden="true">{themeMarks[id]} <small>{themeMarks[id]}</small></span>
    <span className="companion-hero-name">{companions[id][0]}</span>
    <Companion id={id} className="companion-lead" />
  </div>
}
export function Companion({ id, mood = 'calm', preview = false, className = '', fallback }: {
  id: CompanionId; mood?: 'calm' | 'happy' | 'worry' | 'thinking' | 'wave'; preview?: boolean; className?: string; fallback?: ReactNode
}) {
  const { prefs } = useCompanions()
  const [broken, setBroken] = useState<string[]>([])
  const character = id
  const customImage = prefs.assets[character]
  const generated = `/companions/art-v2/${character}.webp`
  const image = customImage && !broken.includes(customImage) ? customImage : generated
  const [animated, setAnimated] = useState<string | null>(null)
  const withParts = image === generated && (className === 'companion-lead' || mood === 'wave')
  if ((!preview && (!prefs.characters || prefs.theme === 'standard')) || broken.includes(image)) return fallback ?? null
  return <span className={'companion ' + className} data-character={character} data-mood={mood} aria-hidden="true" style={{ color: companions[character][1] }}>
    <img src={image} alt="" decoding="async" loading={preview || withParts ? 'eager' : 'lazy'}
      className={withParts && animated === image ? 'companion-rig-source' : undefined}
      onLoad={() => setAnimated(image)} onError={() => setBroken(previous => [...previous, image])} />
    {withParts && animated === image && <AnimatedPortrait image={image} character={character} />}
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
