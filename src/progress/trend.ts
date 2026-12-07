export type Entry = { date: string; weightKg: number }
export type Avg = { date: string; avgKg: number }

const DAY = 86400000
const t = (d: string) => Date.parse(d) // YYYY-MM-DD parses as UTC

/** Mean of all entries in the 7 days ending on each entry's date (date-6..date). Entries sorted ascending. */
export function rollingAvg(entries: Entry[]): Avg[] {
  return entries.map((e) => {
    const win = entries.filter((x) => t(x.date) <= t(e.date) && t(x.date) >= t(e.date) - 6 * DAY)
    return { date: e.date, avgKg: win.reduce((s, x) => s + x.weightKg, 0) / win.length }
  })
}

/** Latest avg minus the avg of the last point dated on/before (today - days); null if none. */
export function change(avg: Avg[], days: number, today: string): number | null {
  if (!avg.length) return null
  const cutoff = t(today) - days * DAY
  const base = avg.filter((a) => t(a.date) <= cutoff).at(-1)
  return base ? avg[avg.length - 1].avgKg - base.avgKg : null
}
