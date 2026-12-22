import { Companion } from './companions'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Send, MessageCircle } from 'lucide-react'
import { getFoodAdvice, type ChatMessage, type FoodSnapshot } from './cloud'
import type { MealContext } from './meals'
const empty: ChatMessage[] = []
export function FoodChat({ snapshot, meals, dinnerMode = false, onSaveAnswer, history = empty, onHistory, conversationKey = 'food' }: {
 snapshot: FoodSnapshot; meals?: MealContext; dinnerMode?: boolean; onSaveAnswer?: (text: string) => void; history?: ChatMessage[]; onHistory?: (messages: ChatMessage[]) => Promise<boolean>; conversationKey?: string
}) {
 const key = 'moneyflow:chat-recovery:' + conversationKey
 const recovery = useRef(false)
 const [messages, setMessages] = useState<ChatMessage[]>(() => { try { const saved = JSON.parse(localStorage.getItem(key) ?? 'null'); recovery.current = !!saved; return saved ?? history } catch { return history } })
 const [draft, setDraft] = useState(() => { try { return localStorage.getItem(key + ':draft') ?? '' } catch { return '' } })
 const [error, setError] = useState(''), [busy, setBusy] = useState(false), [open, setOpen] = useState(false), [pendingQuestion, setPendingQuestion] = useState('')
 const active = useRef<AbortController | null>(null), dialog = useRef<HTMLDialogElement>(null), log = useRef<HTMLDivElement>(null)
 useEffect(() => () => { active.current?.abort() }, [])
 useEffect(() => { if (!active.current && !recovery.current) setMessages(history) }, [history])
 useEffect(() => { try { localStorage.setItem(key + ':draft', draft) } catch {} }, [draft, key])
 useEffect(() => { if (!open || !dialog.current) return; const element = dialog.current, previous = document.body.style.overflow; document.body.style.overflow = 'hidden'; element.showModal(); return () => { element.close(); document.body.style.overflow = previous } }, [open])
 useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight }, [messages, pendingQuestion, busy, open])
 async function remember(next: ChatMessage[]) {
   recovery.current = true
   try { localStorage.setItem(key, JSON.stringify(next)) } catch {}
   if (!onHistory || await onHistory(next)) { recovery.current = false; try { localStorage.removeItem(key) } catch {} }
   else setError('会話のクラウド保存が完了していません。この端末で保護しています。')
 }
 async function send(question: string) {
   if (active.current || !question.trim()) return
   const controller = new AbortController(); active.current = controller
   const timer = window.setTimeout(() => controller.abort(), 60000)
   setBusy(true); setError(''); setPendingQuestion(question.trim())
   const pending: ChatMessage[] = [...messages, { role: 'user', content: question.trim() }], context = pending.slice(-11)
   while (context.length > 1 && context.reduce((total, item) => total + item.content.length, 0) > 10000) context.splice(0, 2)
   try {
     const answer = await getFoodAdvice(snapshot, controller.signal, context, meals)
     if (!controller.signal.aborted) { const next: ChatMessage[] = [...pending, { role: 'assistant' as const, content: answer }].slice(-60); setMessages(next); setPendingQuestion(''); setDraft(''); await remember(next) }
   } catch (failure) { setError(controller.signal.aborted ? '回答に時間がかかっています。再試行してください。' : failure instanceof Error ? failure.message : '回答を取得できませんでした。') }
   finally { window.clearTimeout(timer); if (active.current === controller) active.current = null; setBusy(false); setPendingQuestion('') }
 }
 return <div className="food-chat">
   {messages.length > 0 && <p className="chat-preview">{messages.at(-1)?.content.slice(0, 130)}{(messages.at(-1)?.content.length ?? 0) > 130 && '…'}</p>}
   <button className="primary chat-open" onClick={() => setOpen(true)}><MessageCircle size={19} />{messages.length ? '続けて相談する' : 'AIに相談する'}</button>
   {open && createPortal(<dialog ref={dialog} className="chat-dialog" aria-labelledby="chat-title" onCancel={() => setOpen(false)}>
    <div className="chat-shell"><header className="chat-header"><h2 id="chat-title">{dinnerMode ? '献立買い物AI' : '食費の相談'}</h2><button className="quiet" aria-label="チャットを閉じる" onClick={() => setOpen(false)}><X size={23} /></button></header>
     <div className="chat-log" ref={log} role="log" aria-live="polite" aria-label="AIとの会話">
      {messages.length === 0 && <button className="quiet" disabled={busy} onClick={() => void send(dinnerMode ? '選択日の予定と家族の好みを踏まえ、5人分の献立と買い物リストを提案して。手持ち食材は確認して。' : '食費予算を見て、今日からの工夫を教えて。')}>献立と買い物リストを相談</button>}
      {messages.map((item, index) => <div key={index} className={'chat-message chat-' + item.role}><small className="companion-title">{item.role === 'assistant' && <Companion id="pudding" />}{item.role === 'user' ? 'あなた' : 'AI'}</small><p>{item.content}</p>{item.role === 'assistant' && onSaveAnswer && <button className="quiet" disabled={busy} onClick={() => { setOpen(false); onSaveAnswer(item.content) }}>買い物メモに保存</button>}</div>)}
      {pendingQuestion && <div className="chat-message chat-user"><small>あなた</small><p>{pendingQuestion}</p></div>}
      {busy && <p className="hint companion-title" role="status"><Companion id="pudding" mood="thinking" />回答を作成中…</p>}{error && <p className="notice" role="alert">{error}</p>}
     </div>
     <footer className="chat-composer"><form onSubmit={event => { event.preventDefault(); void send(draft) }}><label className="sr-only" htmlFor="chat-draft">続けて質問する</label><textarea id="chat-draft" value={draft} onChange={event => setDraft(event.target.value)} rows={2} maxLength={1000} disabled={busy} placeholder={messages.length ? '回答について、続けて質問する…' : '献立や買い物について質問…'} required /><button className="primary" disabled={busy || !draft.trim()} aria-label="質問を送信"><Send size={21} /></button></form>
      <div className="chat-footer-actions"><small>会話は保存し、直近のやり取りをAIが参照します。</small><button className="quiet" disabled={busy} onClick={() => { if (window.confirm('この日の会話を新しくしますか？')) { setMessages([]); setError(''); void remember([]) } }}>新しい相談</button></div>
     </footer>
    </div>
   </dialog>, document.body)}
 </div>
}
