import type { Ledger } from './model.ts'
export function arranged<T>(items: T[], order: string[] | undefined, id: (item: T) => string): T[] {
  if (!order?.length) return items
  const rank = new Map(order.map((value, index) => [value, index]))
  return items.map((item, index) => ({ item, index })).sort((a, b) => (rank.get(id(a.item)) ?? order.length + a.index) - (rank.get(id(b.item)) ?? order.length + b.index)).map(row => row.item)
}
export function orderedLedger(data: Ledger): Ledger {
  const orders = data.listOrder ?? {}
  return { ...data, categories: arranged(data.categories, orders.categories, row => row.id), fixed: arranged(data.fixed, orders.fixed, row => row.id), incomes: arranged(data.incomes, Object.entries(orders).filter(([key]) => key.startsWith('income:')).flatMap(([, ids]) => ids), row => row.id), favoriteMeals: data.favoriteMeals && arranged(data.favoriteMeals, orders.meals, row => row.id) }
}
