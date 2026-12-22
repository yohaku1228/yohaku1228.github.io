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
const portraitMasks: Record<CompanionId, string> = {
  cloud: '0% 60%,26% 18%,38% 5%,56% 0%,71% 6%,82% 20%,100% 48%,100% 72%,89% 80%,78% 77%,78% 95%,26% 100%,23% 87%,9% 96%,0% 90%',
  moon: '0% 5%,9% 3%,38% 28%,64% 28%,93% 0%,100% 2%,97% 43%,94% 79%,85% 92%,64% 100%,24% 98%,8% 90%,0% 64%',
  bloom: '9% 20%,16% 4%,28% 0%,47% 7%,51% 15%,65% 3%,79% 3%,91% 16%,90% 39%,99% 55%,100% 73%,88% 89%,70% 100%,25% 99%,9% 88%,1% 69%,0% 36%',
  ribbon: '7% 13%,18% 10%,35% 16%,46% 12%,50% 2%,65% 0%,74% 8%,85% 4%,97% 18%,100% 39%,96% 55%,100% 66%,94% 82%,85% 93%,77% 100%,26% 98%,9% 88%,0% 73%,3% 49%',
  pudding: '0% 24%,13% 16%,33% 10%,42% 2%,63% 0%,77% 11%,84% 27%,99% 44%,100% 70%,92% 80%,83% 76%,82% 99%,18% 100%,8% 85%,10% 49%,0% 43%',
  leaf: '3% 0%,22% 0%,24% 24%,48% 9%,64% 20%,73% 30%,100% 24%,100% 40%,83% 48%,89% 72%,88% 90%,73% 98%,25% 100%,5% 90%,0% 77%,4% 55%',
  drop: '0% 48%,10% 39%,19% 23%,39% 14%,56% 0%,73% 0%,82% 16%,90% 24%,97% 45%,100% 71%,92% 85%,75% 99%,19% 97%,5% 88%,0% 73%',
  sprout: '0% 25%,10% 10%,31% 5%,44% 13%,56% 4%,77% 0%,90% 9%,98% 24%,99% 42%,92% 55%,99% 66%,97% 83%,82% 98%,23% 100%,7% 92%,0% 70%,6% 54%',
  stars: '0% 32%,4% 13%,18% 2%,38% 0%,48% 9%,53% 24%,63% 15%,82% 11%,94% 16%,99% 30%,100% 72%,96% 87%,81% 98%,58% 100%,35% 97%,18% 99%,4% 87%,7% 64%',
}
const themeMarks: Record<CompanionId, string> = {
  cloud: '☁', moon: '☾', bloom: '✿', ribbon: '♥', pudding: '✦', leaf: '❋', drop: '◌', sprout: '✧', stars: '✦',
}
const featuredPortraits: Partial<Record<CompanionId, { frame: [number, number, number, number]; mask: string }>> = {
  cloud: { frame: [657, 280, 326, 195], mask: '0% 63%,13% 42%,24% 19%,36% 8%,48% 0%,61% 2%,75% 10%,85% 23%,96% 29%,100% 43%,99% 55%,92% 61%,77% 56%,72% 61%,72% 70%,65% 76%,61% 90%,48% 100%,31% 100%,24% 92%,25% 73%,17% 65%,10% 73%,2% 72%' },
  moon: { frame: [444, 204, 240, 313], mask: '0% 6%,7% 3%,17% 7%,40% 18%,60% 19%,87% 5%,91% 0%,98% 0%,100% 7%,96% 18%,94% 36%,91% 44%,96% 53%,94% 68%,86% 77%,83% 91%,73% 100%,40% 100%,28% 95%,24% 87%,14% 87%,12% 75%,24% 74%,27% 64%,18% 56%,11% 45%,8% 23%' },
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
  if (!preview && (!prefs.characters || prefs.theme === 'standard')) return fallback ?? null
  const character = id
  const customImage = prefs.assets[character]
  const image = customImage && !broken.includes(customImage) ? customImage : sheet
  const featured = className === 'companion-lead' ? featuredPortraits[character] : undefined
  const [x, y, width, height] = featured?.frame ?? portraits[character]
  if (broken.includes(image)) return fallback ?? null
  const markBroken = () => setBroken(previous => [...previous, image])
  return <span className={'companion ' + className} data-character={character} data-mood={mood} aria-hidden="true" style={{ color: companions[character][1] }}>
    {image !== sheet ?
      <img src={image} alt="" decoding="async" loading={preview ? 'eager' : 'lazy'} onError={markBroken} /> :
      <span className="companion-portrait" style={{ clipPath: `polygon(${featured?.mask ?? portraitMasks[character]})`, aspectRatio: width + ' / ' + height, width: width >= height ? '100%' : undefined, height: height > width ? '100%' : undefined }}>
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
