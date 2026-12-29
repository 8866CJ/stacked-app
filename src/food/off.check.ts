import assert from 'node:assert/strict'
import { fromOff, validUpc } from './off.ts'
assert.ok(validUpc('096619756803') && validUpc('0096619756803'))
assert.ok(!validUpc('096619756804') && !validUpc('12345') && !validUpc('abc'))
const nutriments = { 'energy-kcal_100g': 250, 'energy-kcal_serving': 275, proteins_100g: '10', proteins_serving: 11, fat_100g: 5, fat_serving: 5.5, carbohydrates_100g: 41, carbohydrates_serving: 45.1 }
const p = { brands: 'Acme,Other', product_name: 'Plain Bagels', quantity: '660 g', product_quantity: 660, serving_quantity: '110', serving_size: '1 bagel (110 g)', nutriments }
const bagel = fromOff(p, '1', null)
assert.deepEqual([bagel.product, bagel.cal, bagel.protein, bagel.servings, bagel.odd], ['Acme Plain Bagels', 275, 11, 6, false])
const weighed = fromOff(p, '1', 56)
assert.deepEqual([weighed.cal, weighed.protein, weighed.servings], [140, 5.6, 11.8])
assert.equal(fromOff({ ...p, product_name: 'ACME Bagels' }, '1', null).product, 'ACME Bagels')
const single = fromOff({ ...p, quantity: '110 g', product_quantity: 110 }, '1', null)
assert.deepEqual([single.servings, single.size, single.cal], [null, '', 275])
const empty = fromOff({}, '1', null) // missing stays missing, never 0
assert.deepEqual([empty.cal, empty.protein, empty.servings, empty.product], [null, null, null, ''])
assert.ok(fromOff({ ...p, nutriments: { ...nutriments, 'energy-kcal_serving': 1150 } }, '1', null).odd)
console.log('off ok')
