// Fast food near Windward Pkwy, for weekends. Approximate numbers from the chains' published nutrition (checked 2026-12-28).
// No prices: they vary by store, and parents usually pay.
export type EatOut = { id: string; place: string; name: string; cal: number; protein: number; fat: number; carbs: number }

const o = (id: string, place: string, name: string, cal: number, protein: number, fat: number, carbs: number): EatOut => ({ id: 'out:' + id, place, name, cal, protein, fat, carbs })

export const EAT_OUT: EatOut[] = [
  o('cfa-nuggets', 'Chick-fil-A', '12 nuggets + medium fries', 800, 45, 41, 61),
  o('cfa-sandwich', 'Chick-fil-A', 'Chicken sandwich + 8 grilled nuggets', 550, 54, 21, 42),
  o('mcd-mcdoubles', "McDonald's", '2 McDoubles', 780, 44, 40, 64),
  o('mcd-dqpc', "McDonald's", 'Double Quarter Pounder + medium fries', 1060, 52, 57, 86),
  o('chipotle', 'Chipotle', 'Bowl: double chicken, white rice, cheese', 680, 74, 25, 41),
  o('panda', 'Panda Express', 'Grilled teriyaki chicken + white rice', 720, 48, 14, 100),
  o('shake-shack', 'Shake Shack', 'Double ShackBurger', 760, 51, 48, 27),
  o('five-guys', 'Five Guys', 'Little cheeseburger + little fries', 1135, 35, 55, 112),
]
