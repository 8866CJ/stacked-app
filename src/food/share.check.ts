import assert from 'node:assert'
import { pick, toAnyList, toCsv, toJson, toText, type ShareItem } from './share.ts'

const milk: ShareItem = { store: 'costco', checked: false, name: 'Milk 2%', serving: '1 cup', servings: 21, costCents: 420 }
const odd: ShareItem = { store: 'publix', checked: true, name: '=SUM(A1), "big"', serving: '1 bag', servings: 1, costCents: 199 }
const all = [milk, odd]

// only what's left
assert.deepStrictEqual(pick(all, true), [milk])
assert.deepStrictEqual(pick(all, false), all)
assert.deepStrictEqual(pick([odd], true), [])

// amounts stay servings, never a bare count in front of the name
assert.strictEqual(toAnyList([milk]), 'Milk 2% (1 cup, 21 servings)')
assert.strictEqual(toAnyList([{ ...milk, name: 'Two\nlines', servings: 1 }]), 'Two lines (1 cup)')
assert.strictEqual(toAnyList(all).split('\n').length, 2)

// total matches the items included, empty stores are left out
assert.strictEqual(toText([milk]), "Parents' list\n\nCostco\nMilk 2%: 1 cup, 21 servings\n\nEst. total $4.20")
assert.ok(toText(all).endsWith('Est. total $6.19'))

// quoting and formula protection
assert.strictEqual(toCsv([odd]), 'name,store,serving,servings,estimatedCost\r\n"\'=SUM(A1), ""big""",publix,1 bag,1,1.99')
for (const c of ['+', '-', '@']) assert.ok(toCsv([{ ...milk, name: `${c}x` }]).includes(`\r\n'${c}x,`))

assert.deepStrictEqual(JSON.parse(toJson([milk], '2026-12-28', '2027-01-03')), {
  from: '2026-12-28',
  to: '2027-01-03',
  items: [{ name: 'Milk 2%', store: 'costco', serving: '1 cup', servings: 21, estimatedCost: 4.2 }],
  estimatedTotal: 4.2,
})
console.log('share ok')
