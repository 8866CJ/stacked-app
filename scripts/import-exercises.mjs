// Loads the RepDB exercises we need into D1 (license: in-app use only, so nothing is saved in the repo).
// Usage: npm run import-exercises            (local D1)
//        npm run import-exercises -- --remote (production D1)
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SRC = 'https://exercise-dataset.com'
const remote = process.argv.includes('--remote')

// program slot -> RepDB id
const SLOTS = {
  squat: 'squat', // Barbell Back Squat
  bench: 'bench-press', // Barbell Bench Press
  row: 'barbell-row', // Bent-Over Barbell Row
  leg_curl: 'leg-curl', // Lying Leg Curl
  db_curl: 'bicep-curl', // Dumbbell Bicep Curl
  rdl: 'romanian-deadlift', // Romanian Deadlift (barbell)
  ohp: 'ohp', // Barbell Overhead Press (standing)
  pulldown: 'lat-pulldown',
  leg_press: 'leg-press',
  pushdown: 'tricep-pushdown', // Cable Tricep Pushdown
}
// at-home slot -> [every bench setup's default, then dumbbell-only swap options]
const HOME = {
  h_squat: ['db-goblet-squat', 'db-squat', 'reverse-lunge', 'dumbbell-romanian-deadlift', 'dumbbell-split-squat', 'dumbbell-calf-raise'],
  h_press: ['dumbbell-floor-press', 'db-bench-press', 'incline-db-press', 'db-fly', 'db-svend-press'],
  h_row: ['bent-over-db-row', 'single-arm-db-row', 'chest-supported-db-row', 'renegade-row', 'rear-delt-fly'],
  h_shoulder: ['dumbbell-shoulder-press', 'seated-db-press', 'arnold-press', 'dumbbell-front-raise', 'db-shrug'],
  h_raise: ['lateral-raise', 'seated-dumbbell-lateral-raise', 'side-lying-lateral-raise', 'dumbbell-tricep-extension', 'tricep-kickback'],
  h_curl: ['bicep-curl', 'hammer-curl', 'concentration-curl', 'seated-dumbbell-curl', 'overhead-tricep-extension'],
}
const NO_GYM = new Set(['', 'resistance_band', 'loop_band', 'kettlebell', 'suspension_trainer', 'rings', 'bosu_ball', 'stability_ball', 'sandbag', 'medicine_ball', 'slam_ball', 'wall_ball', 'climbing_rope', 'battle_rope', 'plyo_box', 'jump_rope'])

const data = (await (await fetch(`${SRC}/exercises.json`)).json()).exercises
const byId = new Map(data.map((e) => [e.id, e]))
const picked = new Map() // id -> Set of slots

for (const [slot, id] of Object.entries(SLOTS)) {
  const d = byId.get(id)
  if (!d) {
    console.warn(`WARNING: ${slot} -> "${id}" not found in dataset, skipped`)
    continue
  }
  const add = (e) => picked.set(e.id, (picked.get(e.id) ?? new Set()).add(slot))
  add(d)
  const score = (e) =>
    (e.variation_group && e.variation_group === d.variation_group ? 4 : 0) +
    (e.category === d.category ? 1 : 0) +
    (e.mechanic === d.mechanic ? 1 : 0) +
    (e.equipment === d.equipment ? 1 : 0) +
    e.primary_muscles.filter((m) => d.primary_muscles.includes(m)).length
  data
    .filter((e) => e.id !== id && !e.is_bodyweight && !NO_GYM.has(e.equipment ?? '') && e.category === d.category && e.mechanic === d.mechanic && ['beginner', 'intermediate'].includes(e.difficulty) && e.images?.flat?.start && e.primary_muscles.some((m) => d.primary_muscles.includes(m)))
    .sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))
    .slice(0, 6)
    .forEach(add)
}

for (const [slot, ids] of Object.entries(HOME))
  for (const id of ids) {
    if (byId.has(id)) picked.set(id, (picked.get(id) ?? new Set()).add(slot))
    else console.warn(`WARNING: ${slot} -> "${id}" not found in dataset, skipped`)
  }

const q = (v) => (v == null || v === '' ? 'null' : `'${String(v).replaceAll("'", "''")}'`)
const url = (p) => (p ? `${SRC}/${p}` : null)
const sql = [...picked].map(([id, slots]) => {
  const e = byId.get(id), f = e.images?.flat ?? {}
  const cols = [id, e.name_en, JSON.stringify(e.primary_muscles), JSON.stringify(e.secondary_muscles ?? []), e.equipment ?? '', e.category, e.difficulty, e.variation_group, JSON.stringify(e.instructions_en ?? []), JSON.stringify(e.tips_en ?? []), url(f.start ?? f.main), url(f.peak), `,${[...slots].join(',')},`]
  const names = 'id, name, primary_muscles, secondary_muscles, equipment, category, difficulty, variation_group, instructions, tips, image_start, image_peak, slots'
  // upsert (not "insert or replace") so swapped-in rows referenced by program_swaps aren't deleted
  return `insert into exercises (${names}) values (${cols.map(q).join(', ')}) on conflict(id) do update set ${names.split(', ').slice(1).map((c) => `${c} = excluded.${c}`).join(', ')};`
})

const dir = mkdtempSync(join(tmpdir(), 'stacked-ex-'))
const file = join(dir, 'exercises.sql')
try {
  writeFileSync(file, ["update exercises set slots = '';", ...sql].join('\n'))
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'stacked', remote ? '--remote' : '--local', '--file', file], { stdio: 'inherit', shell: true })
  console.log(`Imported ${sql.length} exercises (${remote ? 'remote' : 'local'}).`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
