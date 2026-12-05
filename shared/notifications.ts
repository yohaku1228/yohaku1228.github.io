import { foodWeek, monthly, transactionAmount } from '../refresh/src/finance.ts'
import type { Ledger, Transaction } from '../refresh/src/model.ts'

export const morningTimes = Array.from({ length: 11 }, (_, i) => `${String(5 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
export const booleanSettings = ['combine_morning', 'expense_enabled', 'expense_show_category', 'expense_show_store', 'expense_show_payment', 'expense_show_memo', 'expense_include_excluded', 'dinner_enabled', 'dinner_show_memo', 'dinner_remind_empty', 'budget_enabled', 'budget_show_detail', 'budget_warn_over'] as const
export type NotificationSettings = { morning_time: string } & Record<typeof booleanSettings[number], boolean>
export const defaultNotificationSettings: NotificationSettings = {
 morning_time: '07:00', combine_morning: false,
 expense_enabled: true, expense_show_category: true, expense_show_store: true, expense_show_payment: true,
 expense_show_memo: true, expense_include_excluded: false,
 dinner_enabled: true, dinner_show_memo: true, dinner_remind_empty: true,
 budget_enabled: true, budget_show_detail: true, budget_warn_over: true,
}
export type PushMessage = { kind: string; title: string; body: string; path: string; tag?: string }
export type ExpenseContext = { amount: number; categories: string[]; store: string; payment: string; memo: string; excluded: boolean; actorLabel?: string }
export type MorningContext = { date: string; dinner: { name: string; note: string }[]; budget: number; spent: number; remaining: number; days: number; daily: number }
const shorten = (value: string, max: number) => [...String(value || '')].slice(0, max).join('')
const yen = (value: number) => value.toLocaleString('ja-JP') + '円'
export function expenseContext(ledger: Ledger, transaction: Transaction): ExpenseContext {
 return { amount: transactionAmount(transaction), categories: [...new Set(transaction.items.map(item => ledger.categories.find(c => c.id === item.categoryId)?.name ?? 'その他'))], store: transaction.merchant,
  payment: ledger.payments.find(p => p.id === transaction.paymentId)?.name ?? '', memo: transaction.memo, excluded: transaction.personal }
}
export function morningContext(ledger: Ledger, date: string): MorningContext {
 const month = date.slice(0, 7), totals = monthly(ledger, month), week = foodWeek(ledger, month, date)
 const budget = totals.budget.amounts.food ?? 0, spent = totals.categorySpend.food ?? 0
 return { date, dinner: (ledger.mealHistory ?? []).filter(m => m.date === date && m.status === 'planned').map(m => ({ name: m.name, note: m.note ?? '' })), budget, spent, remaining: budget - spent, days: week.daysLeft, daily: week.daily }
}
export function expenseMessages(settings: NotificationSettings, context: ExpenseContext): PushMessage[] {
 if (!settings.expense_enabled || context.excluded && !settings.expense_include_excluded) return []
 const category = settings.expense_show_category ? `【${shorten(context.categories.join('・'), 50)}】` : ''
 const store = settings.expense_show_store ? shorten(context.store, 60) : ''
 const payment = settings.expense_show_payment && context.payment ? `（${shorten(context.payment, 40)}）` : ''
 const memo = settings.expense_show_memo && context.memo ? '\n' + shorten(context.memo, 160) : ''
 const actor = context.actorLabel ? '\n' + shorten(context.actorLabel, 40) + 'から記録' : ''
 return [{ kind: 'expense', title: '💰 支出を記録しました', body: `${category}${store}${store ? ' ' : ''}${yen(context.amount)}${payment}${memo}${actor}`, path: '/?view=records' }]
}
export function morningMessages(settings: NotificationSettings, context: MorningContext): PushMessage[] {
 const messages: PushMessage[] = []
 if (settings.dinner_enabled && (context.dinner.length || settings.dinner_remind_empty)) {
  const dishes = context.dinner.map(m => shorten(m.name, 45) + (settings.dinner_show_memo && m.note ? `（${shorten(m.note, 60)}）` : '')).slice(0, 6)
  messages.push({ kind: 'dinner', title: '🍽 今日の晩ごはん予定', body: dishes.length ? '今日は「' + dishes.join('・') + '」の予定です。' : '今日の晩ごはんはまだ未定です。献立AIで決めますか？', path: '/?view=dinner' })
 }
 if (settings.budget_enabled) {
  let body = context.budget <= 0 ? '食費予算が未設定です。ホーム画面から設定できます。' : context.remaining < 0 && settings.budget_warn_over ? `食費が予算を${yen(-context.remaining)}超えています。予算と支出を確認しましょう。` : `今日の目安は ${yen(context.daily)} です。`
  if (settings.budget_show_detail && context.budget > 0) body += `（今月残り ${context.days}日 / 残予算 ${yen(context.remaining)}）`
  messages.push({ kind: 'budget', title: '👛 今日の食費目安', body, path: '/?view=home' })
 }
 if (settings.combine_morning && messages.length > 1) return [{ kind: 'morning', title: '☀️ 今日の晩ごはん＆食費目安', body: messages.map(m => m.body).join('\n'), path: '/?view=dinner' }]
 return messages
}
export const previewExpense: ExpenseContext = { amount: 3480, categories: ['食費'], store: 'ヤマザワ', payment: '楽天カード', memo: '週末のまとめ買い', excluded: false }
export const previewMorning: MorningContext = { date: '2026-12-05', dinner: [{ name: 'カレー', note: 'サラダ付き' }], budget: 60000, spent: 34100, remaining: 25900, days: 14, daily: 1850 }
