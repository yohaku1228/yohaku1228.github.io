import test from 'node:test'
import assert from 'node:assert/strict'
import { orderedLedger } from './order.ts'
import { starter } from './seed.ts'
import { mergeLedgers } from './sync-merge.ts'
test('category order survives another device editing a name, without changing IDs or totals', () => {
  const base = starter(), local = structuredClone(base), remote = structuredClone(base)
  const ids = base.categories.map(item => item.id).reverse()
  local.listOrder = { categories: ids }
  remote.categories[0].name = '食料品'
  const result = mergeLedgers(base, local, remote)
  assert.equal(result.conflicts.length, 0)
  const displayed = orderedLedger(result.ledger)
  assert.deepEqual(displayed.categories.map(row => row.id), ids)
  assert.equal(displayed.categories.find(row => row.id === 'food')?.name, '食料品')
})
