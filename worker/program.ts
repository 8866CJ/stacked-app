export type Unit = 'lb' | 'kg'
export type Template = 'A' | 'B'
type Kind = 'main-lower' | 'main-upper' | 'accessory' | 'accessory-lower'
export type Exercise = { key: string; name: string; sets: number; reps: number; kind: Kind }
export type Session = { weightKg: number; sets: { weightKg: number; reps: number }[] }

const x = (key: string, name: string, sets: number, reps: number, kind: Kind): Exercise => ({ key, name, sets, reps, kind })

export const PROGRAM: Record<Template, Exercise[]> = {
  A: [
    x('squat', 'Back Squat', 3, 5, 'main-lower'),
    x('bench', 'Bench Press', 3, 5, 'main-upper'),
    x('row', 'Barbell Row', 3, 8, 'main-upper'),
    x('leg_curl', 'Leg Curl', 2, 12, 'accessory'),
    x('db_curl', 'Dumbbell Curl', 2, 12, 'accessory'),
  ],
  B: [
    x('rdl', 'Romanian Deadlift', 3, 8, 'main-lower'),
    x('ohp', 'Overhead Press', 3, 5, 'main-upper'),
    x('pulldown', 'Lat Pulldown', 3, 10, 'accessory'),
    x('leg_press', 'Leg Press', 3, 10, 'accessory-lower'),
    x('pushdown', 'Triceps Pushdown', 2, 12, 'accessory'),
  ],
}
export const EXERCISES = [...PROGRAM.A, ...PROGRAM.B]

export const restSec = (e: Exercise) => (e.kind.startsWith('main') ? 180 : 90)

const LB = 2.20462
const toUnit = (kg: number, u: Unit) => (u === 'lb' ? kg * LB : kg)
const toKg = (v: number, u: Unit) => (u === 'lb' ? v / LB : v)
const isLower = (e: Exercise) => e.key === 'squat' || e.key === 'rdl' || e.key === 'leg_press'
const roundTo = (kg: number, u: Unit) => {
  const step = u === 'lb' ? 5 : 2.5
  return toKg(Math.round(toUnit(kg, u) / step) * step, u)
}

/** sessions: that exercise's past sessions from finished workouts, newest first. */
export function nextTargetKg(sessions: Session[], e: Exercise, unit: Unit): number | null {
  if (!sessions.length) return null
  const ok = (s: Session) => s.sets.length >= e.sets && s.sets.every((t) => t.reps >= e.reps)
  const w = sessions[0].weightKg
  if (ok(sessions[0])) {
    const inc = isLower(e) ? (unit === 'lb' ? 10 : 5) : unit === 'lb' ? 5 : 2.5
    return roundTo(toKg(toUnit(w, unit) + inc, unit), unit)
  }
  let misses = 0
  for (const s of sessions) {
    if (ok(s) || Math.abs(s.weightKg - w) > 0.01) break
    misses++
  }
  return misses >= 3 ? roundTo(w * 0.9, unit) : w
}

export const e1rm = (w: number, reps: number) => (reps === 1 ? w : w * (1 + reps / 30))
