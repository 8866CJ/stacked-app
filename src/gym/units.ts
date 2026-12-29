export type Unit = 'lb' | 'kg'
export type Place = 'gym' | 'home'
export type Setup = 'floor' | 'flat' | 'adjustable'
export type SetRow = { id: number; exercise: string; name: string; setNo: number; weightKg: number; reps: number }
export type Workout = { id: number; template: 'A' | 'B'; place: Place; date: string; finished: boolean; sets: SetRow[] }
export type HowTo = { images: string[]; instructions: string[]; tips: string[]; muscles: string[] }
export type PlanExercise = {
  key: string
  slot: string
  exerciseId: string
  name: string
  sets: number
  reps: number
  restSec: number
  targetKg: number | null
  isStart: boolean
  howTo: HowTo | null
}
export type NewPr = { kind: 'weight' | 'e1rm'; reps: number | null; valueKg: number }
export type PrRow = {
  exercise: string
  name: string
  bestE1rmKg: number | null
  bestE1rmDate: string | null
  byReps: { reps: number; weightKg: number; date: string }[]
}

export const KG_PER_LB = 1 / 2.20462

/** Rounded to 0.1; String() drops a trailing .0 */
export const toDisplay = (kg: number, unit: Unit) => Math.round((unit === 'lb' ? kg / KG_PER_LB : kg) * 10) / 10
export const fmtW = (kg: number, unit: Unit) => `${toDisplay(kg, unit)} ${unit}`
export const toKg = (value: number, unit: Unit) => (unit === 'lb' ? value * KG_PER_LB : value)

export const fmtDate = (d: string) =>
  new Date(d + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '')

/** At home weights are per dumbbell; the goblet squat uses just one. */
export const perHand = (place: Place, e: PlanExercise) => place === 'home' && e.exerciseId !== 'db-goblet-squat'
export const title = (w: { place: Place; template: 'A' | 'B' }) => (w.place === 'home' ? 'At home workout' : `Gym workout ${w.template}`)

/** Records per logged set, keyed `exercise|setNo`. */
export type Records = Record<string, { list: NewPr[]; at: number }>
/** An exercise's best record of each kind across its logged sets. */
export function bestPrs(records: Records, exercise: string) {
  const mine = Object.entries(records).filter(([k]) => k.startsWith(`${exercise}|`)).map(([, v]) => v)
  const list = (['weight', 'e1rm'] as const).flatMap((kind) => mine.flatMap((m) => m.list.filter((p) => p.kind === kind)).sort((a, b) => b.valueKg - a.valueKg).slice(0, 1))
  return list.length ? { list, at: Math.max(...mine.map((m) => m.at)) } : null
}
export const prText = (p: NewPr, name: string, unit: Unit) =>
  p.kind === 'weight' ? `${name}: ${fmtW(p.valueKg, unit)} x ${p.reps}` : `${name}: est. 1-rep max ${fmtW(p.valueKg, unit)}`

/** Saves in tap order, and `idle`: resolves when every save so far has ended. Read after it, never ahead of a save. */
export { queued, settled as idle } from '@/lib/saves'
