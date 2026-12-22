import { useState, type ReactNode } from 'react'
import { DndContext, MouseSensor, TouchSensor, KeyboardSensor, useSensor, useSensors, closestCenter } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates, arrayMove } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
function Item({ id, label, children, disabled }: { id: string; label: string; children: ReactNode; disabled: boolean }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })
  const { onKeyDown, ...pointerListeners } = listeners ?? {}
  return <div ref={setNodeRef} className="reorder-item" role="listitem" {...pointerListeners} data-reorder-id={id} data-dragging={isDragging} style={{ transform: CSS.Transform.toString(transform), transition }}>
    <div className="reorder-content">{children}</div><button ref={setActivatorNodeRef} type="button" className="reorder-handle" {...attributes} onKeyDown={event => onKeyDown?.(event)} aria-label={label + 'を並べ替え'} disabled={disabled}><GripVertical size={14} aria-hidden="true" /></button>
  </div>
}
export function ReorderList<T>({ items, id, label, render, onReorder }: { items: T[]; id: (item: T) => string; label: (item: T) => string; render: (item: T) => ReactNode; onReorder: (items: T[]) => boolean | Promise<boolean> }) {
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState('')
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { delay: 350, tolerance: 8 } }), useSensor(TouchSensor, { activationConstraint: { delay: 350, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  return <><DndContext accessibility={{ screenReaderInstructions: { draggable: 'スペースで持ち上げ、上下キーで移動、スペースで決定、Escapeで取消。スマートフォンではハンドルを長押しして移動できます。' } }} sensors={sensors} collisionDetection={closestCenter} onDragStart={() => setNotice('移動中です。置く場所で指を離してください。')} onDragCancel={() => setNotice('並べ替えを取り消しました。')} onDragEnd={async ({ active, over }) => {
    if (busy || !over || active.id === over.id) { setNotice(''); return }
    const from = items.findIndex(item => id(item) === active.id), to = items.findIndex(item => id(item) === over.id)
    if (from < 0 || to < 0) return
    setBusy(true)
    try { const ok = await onReorder(arrayMove(items, from, to)); setNotice(ok ? '順番を保存しました。' : '順番を保存できませんでした。') } finally { setBusy(false) }
  }}><SortableContext items={items.map(id)} strategy={verticalListSortingStrategy}><div className="reorder-list" role="list">{items.map(item => <Item key={id(item)} id={id(item)} label={label(item)} disabled={busy}>{render(item)}</Item>)}</div></SortableContext></DndContext>{notice && <p className="hint" role="status">{notice}</p>}</>
}
