/** Scriptable (iOS app) widget source with the user's key filled in. */
export const widgetScript = (origin: string, key: string) => `// Stacked widget. Keep this private: it contains your key.
const req = new Request(${JSON.stringify(origin + '/api/quick/widget')})
req.headers = { Authorization: ${JSON.stringify('Bearer ' + key)} }
req.timeoutInterval = 15
const w = new ListWidget()
w.url = ${JSON.stringify(origin)}
w.backgroundColor = Color.dynamic(new Color('#ffffff'), new Color('#171717'))
const text = Color.dynamic(new Color('#171717'), new Color('#f5f5f5'))
const quiet = Color.dynamic(new Color('#5c5c5c'), new Color('#adadad'))
const accent = Color.dynamic(new Color('#b54708'), new Color('#ff8142'))
const add = (s, font, color, lines) => {
  const t = w.addText(s)
  t.font = font
  t.textColor = color
  t.lineLimit = lines || 1
  t.minimumScaleFactor = 0.7
}
try {
  const d = await req.loadJSON()
  if (req.response.statusCode !== 200) throw new Error('key')
  const next = d.food.meals.find((m) => m.meal === d.food.next)
  add(next ? 'Next: ' + next.title.toLowerCase() : 'Meals', Font.mediumSystemFont(12), quiet)
  add(next ? next.name : d.food.meals.length ? 'All done' : 'Nothing planned', Font.semiboldSystemFont(16), text, 2)
  w.addSpacer()
  add(Math.round(d.food.eaten.protein) + ' of ' + Math.round(d.food.targets.protein) + ' g protein', Font.systemFont(12), accent)
  const status = { active: 'Workout in progress', done: 'Workout done', rest: 'Rest day', 'week-done': 'Workouts done this week', due: 'Workout today' }
  add(status[d.workout.status], Font.systemFont(12), text)
  if (d.money.availableCents !== null) add('$' + (Math.abs(d.money.availableCents) / 100).toFixed(2) + (d.money.availableCents < 0 ? ' over' : ' left'), Font.systemFont(12), text)
} catch (e) {
  add('Stacked', Font.semiboldSystemFont(16), text)
  add("Couldn't load. Check your connection, or copy a new script from Settings.", Font.systemFont(12), quiet, 4)
}
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000)
Script.setWidget(w)
if (config.runsInApp) await w.presentSmall()
Script.complete()
`
