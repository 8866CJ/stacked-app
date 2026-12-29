export type Unit = 'lb' | 'kg'
export type Template = 'A' | 'B'
export type Place = 'gym' | 'home'
export type Setup = 'floor' | 'flat' | 'adjustable'
export const SETUPS: Setup[] = ['floor', 'flat', 'adjustable']
type Kind = 'main-lower' | 'main-upper' | 'accessory' | 'accessory-lower' | 'db' | 'db-small'
/** key = progression identity (the slot, 'h:<repdbId>' at home, or 'x:<repdbId>' when swapped); slot = which program slot it fills. */
export type Exercise = { key: string; slot: string; exerciseId: string; name: string; sets: number; reps: number; kind: Kind; startLb?: number }
export type Session = { weightKg: number; sets: { weightKg: number; reps: number }[] }

const x = (key: string, exerciseId: string, name: string, sets: number, reps: number, kind: Kind): Exercise => ({ key, slot: key, exerciseId, name, sets, reps, kind })

export const PROGRAM: Record<Template, Exercise[]> = {
  A: [
    x('squat', 'squat', 'Back Squat', 3, 5, 'main-lower'),
    x('bench', 'bench-press', 'Bench Press', 3, 5, 'main-upper'),
    x('row', 'barbell-row', 'Barbell Row', 3, 8, 'main-upper'),
    x('leg_curl', 'leg-curl', 'Leg Curl', 2, 12, 'accessory'),
    x('db_curl', 'bicep-curl', 'Dumbbell Curl', 2, 12, 'accessory'),
  ],
  B: [
    x('rdl', 'romanian-deadlift', 'Romanian Deadlift', 3, 8, 'main-lower'),
    x('ohp', 'ohp', 'Overhead Press', 3, 5, 'main-upper'),
    x('pulldown', 'lat-pulldown', 'Lat Pulldown', 3, 10, 'accessory'),
    x('leg_press', 'leg-press', 'Leg Press', 3, 10, 'accessory-lower'),
    x('pushdown', 'tricep-pushdown', 'Triceps Pushdown', 2, 12, 'accessory'),
  ],
}
export const EXERCISES = [...PROGRAM.A, ...PROGRAM.B]

// At home: one short full-body dumbbell workout. Weights are per dumbbell. The first three depend on the bench.
const h = (slot: string, exerciseId: string, name: string, reps: number, kind: Kind, startLb: number): Exercise => ({ key: 'h:' + exerciseId, slot, exerciseId, name, sets: 2, reps, kind, startLb })
const PRESS = { floor: h('h_press', 'dumbbell-floor-press', 'Floor Press', 10, 'db', 20), flat: h('h_press', 'db-bench-press', 'Dumbbell Bench Press', 10, 'db', 20), adjustable: h('h_press', 'incline-db-press', 'Incline Dumbbell Press', 10, 'db', 20) }
const ROW = { floor: h('h_row', 'bent-over-db-row', 'Dumbbell Row', 10, 'db', 20), flat: h('h_row', 'single-arm-db-row', 'One-Arm Dumbbell Row', 10, 'db', 20), adjustable: h('h_row', 'chest-supported-db-row', 'Chest-Supported Row', 10, 'db', 20) }
const SEATED = h('h_shoulder', 'seated-db-press', 'Seated Shoulder Press', 10, 'db', 15)
const SHOULDER = { floor: h('h_shoulder', 'dumbbell-shoulder-press', 'Shoulder Press', 10, 'db', 15), flat: SEATED, adjustable: SEATED }
export const homePlan = (s: Setup): Exercise[] => [
  h('h_squat', 'db-goblet-squat', 'Goblet Squat', 10, 'db', 25),
  PRESS[s],
  ROW[s],
  SHOULDER[s],
  h('h_raise', 'lateral-raise', 'Lateral Raise', 12, 'db-small', 5),
  h('h_curl', 'bicep-curl', 'Bicep Curl', 12, 'db-small', 15),
]
export const HOME_EXERCISES = SETUPS.flatMap(homePlan)

/** A user's swap replaces the slot's exercise but keeps its sets/reps/kind; progression is tracked per real exercise. */
export const swapped = (e: Exercise, exerciseId: string, name: string): Exercise => ({ ...e, key: 'x:' + exerciseId, exerciseId, name })

export const restSec = (e: Exercise) => (e.kind.startsWith('main') ? 180 : e.kind === 'db-small' ? 60 : 90)

const LB = 2.20462
const toUnit = (kg: number, u: Unit) => (u === 'lb' ? kg * LB : kg)
const toKg = (v: number, u: Unit) => (u === 'lb' ? v / LB : v)
const isLower = (e: Exercise) => e.kind.endsWith('lower')
const roundTo = (kg: number, u: Unit, small = false) => {
  const step = (u === 'lb' ? 5 : 2.5) / (small ? 2 : 1)
  return toKg(Math.round(toUnit(kg, u) / step) * step, u)
}

/** sessions: that exercise's past sessions from finished workouts, newest first. */
export function nextTargetKg(sessions: Session[], e: Exercise, unit: Unit): number | null {
  const small = e.kind === 'db-small' // 5 lb is a huge jump on a lateral raise
  if (!sessions.length) return e.startLb ? roundTo(e.startLb / LB, unit, small) : null
  const ok = (s: Session) => s.sets.length >= e.sets && s.sets.every((t) => t.reps >= e.reps)
  const w = sessions[0].weightKg
  if (ok(sessions[0])) {
    const inc = (unit === 'lb' ? 5 : 2.5) * (isLower(e) ? 2 : small ? 0.5 : 1)
    return roundTo(toKg(toUnit(w, unit) + inc, unit), unit, small)
  }
  let misses = 0
  for (const s of sessions) {
    if (ok(s) || Math.abs(s.weightKg - w) > 0.01) break
    misses++
  }
  // 10% off, but at least one full step: on light dumbbells 10% would round back to the same weight
  const step = (unit === 'lb' ? 5 : 2.5) * (small ? 0.5 : 1)
  return misses >= 3 ? Math.min(roundTo(w * 0.9, unit, small), roundTo(toKg(Math.max(0, toUnit(w, unit) - step), unit), unit, small)) : w
}

export const e1rm = (w: number, reps: number) => (reps === 1 ? w : w * (1 + reps / 30))

export const WEEKLY_GOAL = 3
/** dates = finished workout dates. No fixed days: due unless trained today/yesterday or the week's goal is met. */
export function workoutStatus(dates: string[], today: string): { status: 'done' | 'rest' | 'week-done' | 'due'; doneThisWeek: number } {
  const t = Date.parse(today), monday = t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5
  const days = new Set(dates.map((d) => Date.parse(d)))
  const doneThisWeek = [...days].filter((d) => d >= monday && d <= t).length
  const status = days.has(t) ? 'done' : doneThisWeek >= WEEKLY_GOAL ? 'week-done' : days.has(t - 864e5) ? 'rest' : 'due'
  return { status, doneThisWeek }
}
