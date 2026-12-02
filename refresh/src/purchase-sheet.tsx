import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useLedger } from './storage'
export function PurchaseSheet({ children, title, onClose }: { children: ReactNode; title: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), saving = useLedger(state => state.cloudStatus === 'saving')
  useEffect(() => { const element = dialog.current!; const scroll = window.scrollY, style = document.body.style.overflow; element.showModal(); document.body.style.overflow = 'hidden'; return () => { element.close(); document.body.style.overflow = style; window.scrollTo(0, scroll) } }, [])
  return createPortal(<dialog ref={dialog} className="purchase-dialog" aria-label={title} onCancel={event => { if (saving) event.preventDefault(); else onClose() }}><header className="chat-header"><h2>{title}</h2><button className="quiet" disabled={saving} aria-label="入力画面を閉じる" onClick={onClose}><X size={22} /></button></header>{saving && <p className="sheet-save-status" role="status">クラウドに保存中…</p>}<div className="purchase-scroll"><fieldset className="sheet-fields" disabled={saving}>{children}</fieldset></div></dialog>, document.body)
}
