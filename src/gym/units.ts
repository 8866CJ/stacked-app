export type Unit = 'lb' | 'kg'
export type SetRow = { id: number; exercise: string; name: string; setNo: number; weightKg: number; reps: number }
export type Workout = { id: number; template: 'A' | 'B'; date: string; finished: boolean; sets: SetRow[] }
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
