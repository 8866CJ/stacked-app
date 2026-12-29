// What to buy: real packages and typical prices, looked up once on 2026-12-29 and kept as the baseline.
// Costco: mostly warehouse shelf prices from a price tracker. Publix: estimated shelf prices (Instacart listings / 1.15),
// since Publix doesn't publish them. CJ can change any price in the app, and his price wins.
export type Store = 'costco' | 'publix'
/** servings = how many of the food's own servings are in one package */
export type Pack = { unit: string; units: string; size: string; servings: number; cents: number }
/** keeps = days it lasts at home (frozen, if it's something you'd freeze) */
type Buy = { name: string; keeps: number; costco: Pack; publix: Pack }

const p = (unit: string, size: string, servings: number, cents: number, units = unit + 's'): Pack => ({ unit, units, size, servings, cents })
const box = (size: string, servings: number, cents: number) => p('box', size, servings, cents, 'boxes')

export const PACKS: Record<string, Buy> = {
  'Chicken breast': { name: 'Chicken breast', keeps: 120, costco: p('pack', '6 lb', 24, 1794), publix: p('pack', '2.5 lb', 10, 1299) },
  'Chicken thighs (boneless)': { name: 'Boneless chicken thighs', keeps: 120, costco: p('pack', '6 lb', 24, 1974), publix: p('pack', '2 lb', 8, 1078) },
  'Chicken nuggets (frozen)': { name: 'Frozen chicken nuggets', keeps: 180, costco: p('bag', '4 lb', 21, 1799), publix: p('bag', '29 oz', 9, 769) },
  'Egg': { name: 'Eggs', keeps: 35, costco: p('carton', '24 ct', 24, 358), publix: p('carton', '18 ct', 18, 309) },
  'Ground beef 85/15': { name: 'Ground beef', keeps: 120, costco: p('pack', '6 lb', 24, 3342), publix: p('pack', '2 lb', 8, 1658) },
  'Hamburger bun': { name: 'Hamburger buns', keeps: 9, costco: p('bag', '16 ct', 16, 369), publix: p('pack', '8 ct', 8, 229) },
  'White rice': { name: 'White rice', keeps: 540, costco: p('bag', '25 lb', 162, 2299), publix: p('bag', '5 lb', 32.5, 429) },
  'Pasta': { name: 'Pasta', keeps: 540, costco: p('6-pack', '17.6 oz bags', 52, 1069), publix: box('16 oz', 8, 125) },
  'Bread': { name: 'White bread', keeps: 9, costco: p('twin pack', 'large loaves', 40, 529), publix: p('loaf', '20 oz', 20, 289, 'loaves') },
  'Bagel': { name: 'Plain bagels', keeps: 9, costco: p('pack', '8 ct', 8, 499), publix: p('bag', '6 ct', 6, 529) },
  'Flour tortilla': { name: 'Large flour tortillas', keeps: 45, costco: p('pack', '30 ct', 30, 579), publix: p('pack', '8 ct', 8, 379) },
  'Potato': { name: 'Russet potatoes', keeps: 28, costco: p('bag', '10 lb', 21, 649), publix: p('bag', '5 lb', 13, 579) },
  'Fries (frozen)': { name: 'Frozen fries', keeps: 180, costco: p('bag', '5 lb', 26, 629), publix: p('bag', '32 oz', 10.7, 479) },
  'Milk 2%': { name: '2% milk', keeps: 9, costco: p('gallon', '', 16, 291), publix: p('gallon', '', 16, 399) },
  'Peanut butter': { name: 'Peanut butter', keeps: 180, costco: p('twin pack', '28 oz jars', 49, 999), publix: p('jar', '40 oz', 35, 489) },
  'Protein bar': { name: 'Protein bars', keeps: 240, costco: box('20 ct', 20, 2299), publix: box('6 ct', 6, 849) },
  'Granola bar': { name: 'Granola bars', keeps: 240, costco: box('49 ct', 49, 1499), publix: box('6 pouches', 6, 499) },
  'Broccoli': { name: 'Broccoli florets', keeps: 7, costco: p('bag', '3 lb', 15, 629), publix: p('bag', '14 oz', 4.4, 279) },
  'Side salad': { name: 'Salad mix', keeps: 7, costco: p('tub', '1 lb', 6, 499), publix: p('bag', '12 oz', 3.5, 289) },
  'Apple': { name: 'Gala apples', keeps: 28, costco: p('bag', '4 lb', 10, 549), publix: p('bag', 'about 6', 6, 937) },
  'Green grapes': { name: 'Green grapes', keeps: 9, costco: p('box', '3 lb', 9, 699, 'boxes'), publix: p('bag', '2 lb', 6, 798) },
  'Precooked bacon': { name: 'Precooked bacon', keeps: 60, costco: p('bag', '1 lb', 24, 1799), publix: p('pack', "2.3 oz, Boar's Head", 3.5, 869) },
  'Bacon crumbles': { name: 'Bacon crumbles', keeps: 45, costco: p('bag', '20 oz', 40, 899), publix: p('bag', '6 oz', 12, 529) },
  'White cheddar': { name: 'White cheddar', keeps: 45, costco: p('block', '2 lb', 42, 1249), publix: p('pack', '8 slices', 8, 419) },
  'Shredded Mexican cheese': { name: 'Shredded Mexican cheese', keeps: 60, costco: p('twin pack', '2.5 lb bags', 80, 1343), publix: p('bag', '8 oz', 8, 309) },
}

const SPOILS = 14 // days: anything shorter is bought for the week, not stocked up on

/** The cheaper store. What keeps is compared per serving; what spoils on what this week's need costs, so nothing is bought to throw out. */
export function cheaper(food: string, need: number): Store {
  const { keeps, costco, publix } = PACKS[food]
  const cost = (x: Pack) => (keeps < SPOILS ? Math.max(1, Math.ceil(need / x.servings - 1e-6)) * x.cents : x.cents / x.servings)
  return cost(costco) < cost(publix) ? 'costco' : 'publix'
}
/** Baseline cents for one serving, used for what a meal costs. */
export const perServing = (food: string) => {
  const x = PACKS[food][cheaper(food, 4)]
  return Math.round(x.cents / x.servings)
}

export type BuyRow = { from: string; servings: number; out: number }
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10)
/** Servings left at the start of week `week`: everything bought before, minus what earlier weeks used, minus what went bad. Oldest goes first. */
export function leftAt(week: string, buys: BuyRow[], need: (week: string) => number, keeps: number) {
  let lots: { from: string; n: number }[] = []
  const first = buys.map((b) => b.from).sort()[0]
  for (let w = first; w && w <= week; w = addDays(w, 7)) {
    const here = buys.find((b) => b.from === w)
    if (here?.out) lots = [] // "we're out"
    lots = lots.filter((l) => Date.parse(w) - Date.parse(l.from) < keeps * 864e5)
    if (w === week) break
    if (here?.servings) lots.push({ from: w, n: here.servings })
    let use = need(w)
    for (const l of lots) {
      const n = Math.min(l.n, use)
      l.n -= n
      use -= n
    }
    lots = lots.filter((l) => l.n > 0.01)
  }
  return Math.round(lots.reduce((a, l) => a + l.n, 0) * 100) / 100
}
