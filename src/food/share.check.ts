import assert from 'node:assert'
import { pick, toAnyList, toCsv, toJson, toText, type ShareItem } from './share.ts'

const eggs: ShareItem = { store: 'costco', checked: false, name: 'Eggs', packs: 1, pack: { unit: 'carton', units: 'cartons', size: '24 ct', cents: 589 }, costCents: 589 }
const milk: ShareItem = { store: 'publix', checked: false, name: 'Milk', packs: 2, pack: { unit: 'jug', units: 'jugs', size: '', cents: 399 }, costCents: 798 }
const odd: ShareItem = { store: 'publix', checked: true, name: '=SUM(A1), "big"', packs: 1, pack: null, costCents: 199 }
const all = [eggs, milk, odd]

// only what's left
assert.deepStrictEqual(pick(all, true), [eggs, milk])
assert.deepStrictEqual(pick(all, false), all)
assert.deepStrictEqual(pick([odd], true), [])

// AnyList: one line per item, packages and store, no size or price
assert.strictEqual(toAnyList([eggs, milk, { ...odd, name: 'Hot\nsauce' }]), 'Eggs (1 carton, Costco)\nMilk (2 jugs, Publix)\nHot sauce (Publix)')

// grouped by store with subtotals, empty size and pack null, empty stores left out
assert.strictEqual(
  toText([eggs, milk, { ...odd, name: 'Salsa' }]),
  "Parents' list\n\nCostco, about $6\n- Eggs, 1 carton (24 ct)\n\nPublix, about $10\n- Milk, 2 jugs\n- Salsa\n\nAbout $16 total",
)
assert.strictEqual(toText([eggs]), "Parents' list\n\nCostco, about $6\n- Eggs, 1 carton (24 ct)\n\nAbout $6 total")

for (const s of [toText(all), toAnyList(all), toCsv(all), toJson(all, 'a', 'b')]) assert.ok(!/serving/i.test(s))

// quoting and formula protection
const head = 'name,store,packages,unit,size,packagePrice,estimatedCost'
assert.strictEqual(toCsv([odd]), `${head}\r\n"'=SUM(A1), ""big""",publix,,,,,1.99`)
assert.strictEqual(toCsv([eggs]), `${head}\r\nEggs,costco,1,carton,24 ct,5.89,5.89`)
for (const c of ['+', '-', '@']) assert.ok(toCsv([{ ...eggs, name: `${c}x` }]).includes(`\r\n'${c}x,`))

assert.deepStrictEqual(JSON.parse(toJson([eggs, odd], '2026-12-28', '2027-01-03')), {
  from: '2026-12-28',
  to: '2027-01-03',
  items: [
    { name: 'Eggs', store: 'costco', packages: 1, unit: 'carton', size: '24 ct', packagePrice: 5.89, estimatedCost: 5.89 },
    { name: odd.name, store: 'publix', packages: null, unit: null, size: null, packagePrice: null, estimatedCost: 1.99 },
  ],
  estimatedTotal: 7.88,
})
console.log('share ok')
