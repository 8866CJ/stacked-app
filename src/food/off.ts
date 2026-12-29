// Open Food Facts label -> one of our servings. Pure, so node can run off.check.ts.
export type Label = { product: string; upc: string; size: string; servings: number | null; cal: number | null; protein: number | null; fat: number | null; carbs: number | null; per: string; odd: boolean }

const n = (v: unknown) => (typeof v === 'number' || (typeof v === 'string' && v.trim()) ? (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null) : null)
const r1 = (v: number) => Math.round(v * 10) / 10

/** grams = weight of one of our servings; null = counted (1 bun), so the label's own serving is used. */
export function fromOff(p: Record<string, unknown>, upc: string, grams: number | null): Label {
  const nu = (p.nutriments ?? {}) as Record<string, unknown>, each = n(p.serving_quantity), total = n(p.product_quantity)
  const get = (k: string) => {
    const per100 = n(nu[`${k}_100g`]), g = grams ?? each
    const v = grams === null ? n(nu[`${k}_serving`]) ?? (per100 !== null && g ? (per100 * g) / 100 : null) : per100 === null ? null : (per100 * grams) / 100
    return v === null ? null : r1(v)
  }
  const cal = get('energy-kcal'), protein = get('proteins'), fat = get('fat'), carbs = get('carbohydrates')
  const brand = String(p.brands ?? '').split(',')[0].trim(), name = String(p.product_name ?? '').trim(), one = grams ?? each
  const many = total && one ? r1(total / one) : null, box = many !== null && many > 1 // 1 = the wrapper of a single bar, not the box it came in
  const sum = protein !== null && fat !== null && carbs !== null ? 4 * protein + 4 * carbs + 9 * fat : null
  return {
    product: (name.toLowerCase().startsWith(brand.toLowerCase()) ? name : `${brand} ${name}`).trim().slice(0, 80), upc,
    size: many === null || box ? String(p.quantity ?? '').trim().slice(0, 40) : '', servings: box ? many : null,
    cal: cal === null ? null : Math.round(cal), protein, fat, carbs,
    per: String(p.serving_size ?? '').trim(),
    odd: cal !== null && sum !== null && Math.abs(cal - sum) > Math.max(20, cal * 0.25), // people type these in, so catch slips
  }
}

/** UPC-A and EAN-13 check digit, so a misread or mistyped code never looks up the wrong food. */
export function validUpc(s: string) {
  if (!/^(\d{8}|\d{12,14})$/.test(s)) return false
  const d = [...s].map(Number), last = d.pop()!
  return (10 - (d.reverse().reduce((a, x, i) => a + x * (i % 2 ? 1 : 3), 0) % 10)) % 10 === last
}
