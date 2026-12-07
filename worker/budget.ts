// Pure budget math. Dates are 'YYYY-MM-DD' strings; weeks run Monday-Sunday.
const DAY = 86_400_000
const ms = (d: string) => Date.parse(d + 'T00:00:00Z')
const fmt = (t: number) => new Date(t).toISOString().slice(0, 10)

export type BudgetSettings = { weeklyBudgetCents: number; anchorWeek: string; anchorCarryCents: number }

export const addDays = (d: string, n: number) => fmt(ms(d) + n * DAY)
export const weekStart = (d: string) => addDays(d, -((new Date(ms(d)).getUTCDay() + 6) % 7))
export const weeksBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / (7 * DAY))

// Carry into `week`: leftover adds, overspend subtracts. Spent = expenses dated in [anchorWeek, week).
export const carryInto = (week: string, s: BudgetSettings, spentSinceAnchorBeforeWeek: number) =>
  s.anchorCarryCents + weeksBetween(s.anchorWeek, week) * s.weeklyBudgetCents - spentSinceAnchorBeforeWeek

export const available = (s: BudgetSettings, carry: number, spentThisWeek: number) =>
  s.weeklyBudgetCents + carry - spentThisWeek
