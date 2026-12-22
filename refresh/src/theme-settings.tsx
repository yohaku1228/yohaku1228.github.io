import { Companion, companionIds, companions, prepareCompanionImage, useCompanions, type CompanionId } from './companions'
import { useEffect, useState } from 'react'
import type { Ledger } from './model'
import { applyTheme, defaultTheme } from './theme'
import { Field, Panel, type Save } from './ui'

export function ThemeSettings({ data, save }: { data: Ledger; save: Save }) {
  const { prefs, update } = useCompanions()
  const [assetId, setAssetId] = useState<CompanionId>('cloud')
  const [assetBusy, setAssetBusy] = useState(false)
  const [themeNotice, setThemeNotice] = useState('')
  const saved = data.themeColor ?? defaultTheme
  const [color, setColor] = useState(saved)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (prefs.theme !== 'standard') return
    applyTheme(color)
    return () => applyTheme(saved)
  }, [color, saved, prefs.theme])
  const themeChoices = ['standard', 'all', ...companionIds] as const
  const toggles = [['characters', 'キャラクター表示'], ['motion', 'アニメーション'], ['feedback', '操作時の演出'], ['seasonal', '季節と誕生日の演出']] as const
  const change = (patch: Parameters<typeof update>[0]) => {
    const saved = update(patch)
    setThemeNotice(saved ? 'この端末に保存しました。' : '端末に保存できませんでした。')
  }
  async function upload(file: File) {
    setAssetBusy(true)
    try { change({ assets: { ...prefs.assets, [assetId]: await prepareCompanionImage(file) } }) }
    catch (error) { setThemeNotice(error instanceof Error ? error.message : '画像を読み込めませんでした。') }
    finally { setAssetBusy(false) }
  }
  return <div className="stack">
    <Panel title="テーマ">
      <div className="companion-theme-grid" role="group" aria-label="この端末のテーマ">
        {themeChoices.map(id => (
          <button type="button" key={id} disabled={assetBusy} aria-pressed={prefs.theme === id} onClick={() => change({ theme: id })}>
            {id === 'standard' ? <span className="theme-swatch" aria-hidden="true" style={{ background: saved }} /> :
              id === 'all' ? <span className="companion-preview-group"><Companion id="cloud" preview /><Companion id="bloom" preview /></span> :
              <Companion id={id} preview />}
            <span>{id === 'standard' ? '標準' : id === 'all' ? 'みんなのパステル' : companions[id][0]}</span>
          </button>
        ))}
      </div>
      <p className="hint">テーマと演出はこの端末ごとに設定できます。カードのイラストはオリジナルの見本です。</p>
      <div className="companion-options">
        {toggles.map(([key, label]) => <label className="check" key={key}><input type="checkbox" checked={prefs[key]} disabled={assetBusy} onChange={event => change({ [key]: event.target.checked })} />{label}</label>)}
      </div>
      <Field label="アニメーション量"><select value={prefs.amount} disabled={assetBusy || !prefs.motion} onChange={event => {
        const value = event.target.value
        if (value === 'low' || value === 'normal' || value === 'high') change({ amount: value })
      }}><option value="low">少なめ</option><option value="normal">標準</option><option value="high">多め</option></select></Field>
      <details><summary>キャラクター画像を差し替え</summary>
        <p className="hint">利用できる画像を選べます。画像はこの端末に保存します。</p>
        <Field label="差し替えるキャラクター"><select value={assetId} disabled={assetBusy} onChange={event => setAssetId(event.target.value as CompanionId)}>
          {companionIds.map(id => <option key={id} value={id}>{companions[id][0]}</option>)}
        </select></Field>
        <Field label="画像を選ぶ"><input type="file" accept="image/png,image/webp,image/jpeg" disabled={assetBusy} onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void upload(file)
        }} /></Field>
        {prefs.assets[assetId] && <button className="quiet" type="button" disabled={assetBusy} onClick={() => change({ assets: { ...prefs.assets, [assetId]: undefined } })}>見本に戻す</button>}
      </details>
      {themeNotice && <p className="hint" role="status">{themeNotice}</p>}
    </Panel>
    {prefs.theme === 'standard' && <Panel title="標準テーマの色">
    <form className="theme-form" onSubmit={event => { event.preventDefault(); if (save(old => ({ ...old, themeColor: color }))) setNotice('テーマを保存しました。') }}>
      <Field label="サイトの色"><input className="theme-color-input" aria-label="サイトの色" type="color" value={color} onChange={event => { setColor(event.target.value); setNotice('') }} /></Field>
      <p className="hint">標準テーマの色は家計と一緒に共有されます。</p>
      <div className="actions"><button className="primary">この色を保存</button><button className="quiet" type="button" onClick={() => { setColor(defaultTheme); setNotice('') }}>青に戻す</button></div>
      {notice && <p className="hint" role="status">{notice}</p>}
    </form>
  </Panel>}</div>
}
