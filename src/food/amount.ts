// Turns "2 servings of 4 oz raw" into "8 oz raw". Reads the leading number of a food's own serving text, so edited foods work too.
const COUNT = new Set(['cup', 'slice', 'bagel', 'bun', 'bar', 'strip', 'piece', 'tray', 'plate', 'meal', 'pouch'])
const FRACTIONS: [number, string][] = [[0.25, '1/4'], [1 / 3, '1/3'], [0.5, '1/2'], [2 / 3, '2/3'], [0.75, '3/4']]

const show = (n: number) => {
  const whole = Math.floor(n + 0.02), f = FRACTIONS.find(([v]) => Math.abs(n - whole - v) < 0.02)
  return f ? (whole ? `${whole} ${f[1]}` : f[1]) : String(Math.round(n * 10) / 10)
}

export function amount({ serving, servings }: { serving: string; servings: number }) {
  const m = /^\s*(?:(\d+)\/(\d+)|(\d*\.?\d+))\s+(\S+)(.*)$/.exec(serving)
  if (!m) return servings === 1 ? serving : `${show(servings)} x ${serving}`
  const n = (m[1] ? Number(m[1]) / Number(m[2]) : Number(m[3])) * servings
  const one = m[4].replace(/s$/, '')
  return `${show(n)} ${COUNT.has(one) ? one + (n > 1 ? (one.endsWith('ch') ? 'es' : 's') : '') : m[4]}${m[5]}`
}
