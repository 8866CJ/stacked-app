// What to buy: real packages and typical prices, looked up once on 2026-12-29 and kept as the baseline.
// Costco: mostly warehouse shelf prices from a price tracker. Publix: estimated shelf prices (Instacart listings / 1.15),
// since Publix doesn't publish them. CJ can change any price in the app, and his price wins.
export type Store = 'costco' | 'publix'
/** servings = how many of the food's own servings are in one package */
export type Macros = { cal: number; protein: number; fat: number; carbs: number }
/** per = the product's own label, for one of OUR servings; null = no label found, the food keeps its generic numbers */
export type Pack = { product: string; unit: string; units: string; size: string; servings: number; cents: number; per: Macros | null }
/** keeps = days it lasts at home (frozen, if it's something you'd freeze) */
/** grams = weight of one of our servings, to convert a scanned label; null = counted (1 bun), so the label's serving is used as is */
export type Buy = { keeps: number; grams: number | null; costco: Pack; publix: Pack }

const p = (product: string, unit: string, size: string, servings: number, cents: number, per: [number, number, number, number] | null, units = unit + 's'): Pack =>
  ({ product, unit, units, size, servings, cents, per: per && { cal: per[0], protein: per[1], fat: per[2], carbs: per[3] } })

// Store brand first, a name brand where there is no good store version. Labels from USDA, SmartLabel, Open Food Facts and store listings.
export const PACKS: Record<string, Buy> = {
  'Chicken breast': {
    keeps: 120, grams: 112,
    costco: p('Boneless skinless chicken breast', 'pack', '6 lb', 24, 1794, [134, 25.2, 2.9, 0]),
    publix: p('Publix Boneless Skinless Chicken Breasts', 'pack', '2.5 lb', 10, 1299, [110, 23, 2.5, 0]),
  },
  'Chicken thighs (boneless)': {
    keeps: 120, grams: 112,
    costco: p('Boneless skinless chicken thighs', 'pack', '6 lb', 24, 1974, [136, 22.1, 4.6, 0]),
    publix: p('Publix All Natural Boneless Skinless Chicken Thighs', 'pack', '2 lb', 8, 1078, [130, 22, 4.5, 0]),
  },
  'Chicken nuggets (frozen)': {
    keeps: 180, grams: null,
    costco: p('Just Bare Lightly Breaded Chicken Breast Chunks', 'bag', '4 lb', 21, 1799, [160, 16, 7, 9]),
    publix: p('Publix Chicken Nuggets', 'bag', '29 oz', 9, 769, [270, 14, 17, 15]),
  },
  'Egg': {
    keeps: 35, grams: null,
    costco: p('Kirkland Signature Cage Free Large Eggs', 'carton', '24 ct', 24, 358, [70, 6, 5, 0]),
    publix: p('Publix Large Grade A Eggs', 'carton', '18 ct', 18, 309, [70, 6, 5, 0]),
  },
  'Ground beef 85/15': {
    keeps: 120, grams: 112,
    costco: p('Kirkland Signature Organic Ground Beef 85/15', 'pack', '4 lb', 16, 2699, [240, 21, 17, 0]),
    publix: p('Publix Ground Round (85/15)', 'pack', '2 lb', 8, 1658, [241, 20.8, 16.8, 0]),
  },
  'Hamburger bun': {
    keeps: 9, grams: null,
    costco: p('Sara Lee Restaurant Style White Hamburger Buns', 'bag', '16 ct', 16, 369, [150, 5, 1.5, 28]),
    publix: p('Publix Hamburger Buns', 'pack', '8 ct (13 oz)', 8, 229, [130, 4, 1, 25]),
  },
  'White rice': {
    keeps: 540, grams: 57,
    costco: p('Kirkland Signature Thai Hom Mali Jasmine Rice', 'bag', '25 lb', 199, 2299, [197, 4.4, 0, 43.8]),
    publix: p('Publix Enriched Extra Long Grain Rice', 'bag', '5 lb', 39.8, 429, [203, 3.8, 0, 45.6]),
  },
  'Pasta': {
    keeps: 540, grams: 56,
    costco: p('Garofalo Organic Pasta Variety Pack', '6-pack', '6 x 17.6 oz', 52, 1069, null),
    publix: p('Publix Spaghetti', 'box', '16 oz', 8, 125, [210, 7, 1, 41], 'boxes'),
  },
  'Bread': {
    keeps: 9, grams: null,
    costco: p('Bunny White Sandwich Bread', 'twin pack', '2 x 24 oz', 48, 529, [70, 2, 1, 13]),
    publix: p('Publix White Sandwich Enriched Bread', 'loaf', '20 oz', 24, 289, [65, 2, 0.8, 12], 'loaves'),
  },
  'Bagel': {
    keeps: 9, grams: null,
    costco: p('Costco Bakery Plain Bagels', 'pack', '8 ct', 8, 499, null),
    publix: p("Thomas' Plain Bagels", 'bag', '6 ct (20 oz)', 6, 529, [270, 10, 1.5, 53]),
  },
  'Flour tortilla': {
    keeps: 45, grams: null,
    costco: p('Guerrero 10" Burrito Flour Tortillas', 'pack', '30 ct (2 x 15)', 30, 579, [210, 5, 7, 32]),
    publix: p('Mission Large Burrito Flour Tortillas', 'pack', '8 ct (20 oz)', 8, 379, [210, 6, 4.5, 35]),
  },
  'Potato': {
    keeps: 28, grams: 173,
    costco: p('Russet potatoes', 'bag', '10 lb', 21, 649, [168, 4.5, 0.2, 38.6]),
    publix: p('Russet potatoes', 'bag', '5 lb', 13, 579, [164, 4.5, 0.2, 37]),
  },
  'Fries (frozen)': {
    keeps: 180, grams: 84,
    costco: p('Kirkland Signature Extra Crispy French Fries', 'bag', '5 lb', 27, 629, [150, 2, 6, 21]),
    publix: p('Publix French-Fried Potatoes, Classic Cut', 'bag', '32 oz', 10.7, 479, [100, 1, 3.5, 17]),
  },
  'Milk 2%': {
    keeps: 9, grams: 240,
    costco: p('Kirkland Signature 2% Reduced Fat Milk', 'gallon', '', 16, 291, [120, 8, 5, 12]),
    publix: p('Publix 2% Reduced Fat Milk', 'gallon', '', 16, 399, [120, 8, 5, 13]),
  },
  'Peanut butter': {
    keeps: 180, grams: 32,
    costco: p('Kirkland Signature Organic Creamy Peanut Butter', 'twin pack', '2 x 28 oz', 49, 999, [180, 8, 15, 7]),
    publix: p('Publix Creamy Peanut Butter', 'jar', '40 oz', 35, 489, [180, 7, 15, 8]),
  },
  'Protein bar': {
    keeps: 240, grams: null,
    costco: p('Kirkland Signature Protein Bar Chocolate Chip Cookie Dough', 'box', '20 ct', 20, 2299, [190, 21, 7, 22], 'boxes'),
    publix: p('Pure Protein Chocolate Peanut Butter Bars', 'box', '6 ct', 6, 849, [200, 20, 7, 17], 'boxes'),
  },
  'Granola bar': {
    keeps: 240, grams: null,
    costco: p("Nature Valley Crunchy Oats 'n Honey Granola Bars", 'box', '49 pouches', 49, 1499, [190, 3, 7, 29], 'boxes'),
    publix: p('Publix Oats & Honey Granola Bars', 'box', '6 pouches (8.9 oz)', 6, 375, [190, 3, 7, 29], 'boxes'),
  },
  'Broccoli': {
    keeps: 7, grams: 91,
    costco: p('Broccoli florets', 'bag', '3 lb', 15, 629, [31, 2.5, 0.4, 6]),
    publix: p('Publix Broccoli Florets, Steam-In-Bag', 'bag', '14 oz', 4.4, 279, [21, 2.1, 0, 4.3]),
  },
  'Side salad': {
    keeps: 7, grams: 85,
    costco: p('Organic spring mix', 'tub', '1 lb', 6, 499, null),
    publix: p('Publix American Salad Blend', 'bag', '12 oz', 4, 289, [15, 1, 0, 3]),
  },
  'Apple': {
    keeps: 28, grams: 182,
    costco: p('Gala apples', 'bag', '4 lb', 11, 549, [98, 0.4, 0.2, 23.6]),
    publix: p('Gala apples', 'bag', 'about 6', 6, 937, [95, 0.5, 0.3, 25]),
  },
  'Green grapes': {
    keeps: 9, grams: 151,
    costco: p('Green seedless grapes', 'box', '3 lb', 9, 699, [104, 1.1, 0.2, 27.3], 'boxes'),
    publix: p('Green seedless grapes', 'bag', '2 lb', 6, 798, [104, 1.1, 0.2, 27.3]),
  },
  'Precooked bacon': {
    keeps: 60, grams: null,
    costco: p('Kirkland Signature Fully Cooked Bacon', 'bag', '1 lb', 24, 1149, [90, 6, 6, 0]),
    publix: p("Boar's Head Fully Cooked Bacon", 'pack', '2.29 oz', 7, 869, [47, 2.7, 4, 0]),
  },
  'Bacon crumbles': {
    keeps: 45, grams: 14,
    costco: p('Kirkland Signature Bacon Crumbles', 'bag', '20 oz', 40, 899, [60, 4, 4, 0]),
    publix: p('Publix 100% Real Bacon Bits', 'bag', '6 oz', 12, 529, [60, 6, 4, 0]),
  },
  'White cheddar': {
    keeps: 45, grams: null,
    costco: p('Tillamook Extra Sharp White Cheddar', 'block', '2 lb', 43, 1249, [90, 4.5, 7.5, 0.8]),
    publix: p('Cracker Barrel Vermont Sharp White Cheddar Slices', 'pack', '8 slices', 8, 419, [120, 6, 10, 0]),
  },
  'Shredded Mexican cheese': {
    keeps: 60, grams: 28,
    costco: p('Kirkland Signature Shredded Mexican Style Blend Cheese', 'twin pack', '2 x 2.5 lb', 80, 1343, [110, 6, 8, 1]),
    publix: p('Publix Mexican Four Cheese Blend, Fancy Shredded', 'bag', '8 oz', 8, 309, [110, 6, 8, 1]),
  },
}

const SPOILS = 14 // days: anything shorter is bought for the week, not stocked up on

/** The cheaper store. What keeps is compared per serving; what spoils on what this week's need costs, so nothing is bought to throw out. */
export function cheaper({ keeps, costco, publix }: Buy, need: number): Store {
  const cost = (x: Pack) => (keeps < SPOILS ? Math.max(1, Math.ceil(need / x.servings - 1e-6)) * x.cents : x.cents / x.servings)
  return cost(costco) < cost(publix) ? 'costco' : 'publix'
}
/** Baseline cents for one serving, used for what a meal costs. */
export const perServing = (b: Buy) => {
  const x = b[cheaper(b, 4)]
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
