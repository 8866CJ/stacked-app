// Stacked widgets for Scriptable. Phones load this file through the small script pasted from Settings,
// so changes here reach every widget without pasting again. No key in here: it lives in the iOS Keychain.
/* global args, config, Alert, Color, DrawContext, FileManager, Font, Keychain, ListWidget, Pasteboard, Rect, Request, Script, SFSymbol, Size, module */
const KEY = 'stacked-key'
const KEY_SHAPE = /stk_[\w-]{20,}/ // real keys are longer; this skips placeholder text
const day = (light, dark) => Color.dynamic(new Color(light), new Color(dark))
const C = { bg: day('#ffffff', '#171717'), text: day('#171717', '#f5f5f5'), quiet: day('#5c5c5c', '#adadad'), accent: day('#b54708', '#ff8142'), track: day('#e5e5e5', '#3a3a3a'), onAccent: day('#ffffff', '#1a1a1a'), chip: day('#f0f0f0', '#2b2b2b') }
const WORKOUT = { active: 'In progress', done: 'Done today', rest: 'Rest day', 'week-done': 'Done this week', due: 'Workout today' }
const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',')
const dollars = (c) => (c === null ? 'Set a budget' : '$' + (Math.abs(c) / 100).toFixed(2))
// Must match the names in CJ's Shortcuts app exactly (Settings.tsx suggests the same ones).
const SHORTCUT = { ate: 'Post URL and Return to Home Screen', spend: 'Log Spend and Return Home', weight: 'Log Weight and Return Home' }
const runs = (name) => 'shortcuts://run-shortcut?name=' + encodeURIComponent(name)

function label(parent, s, size, { color = C.text, bold = false, lines = 1 } = {}) {
  const t = parent.addText(s)
  t.font = bold ? Font.semiboldSystemFont(size) : Font.systemFont(size)
  if (color) t.textColor = color
  t.lineLimit = lines
  t.minimumScaleFactor = 0.7
  return t
}
function icon(parent, name, size, color) {
  const i = parent.addImage(SFSymbol.named(name).image)
  i.imageSize = new Size(size, size)
  if (color) i.tintColor = color
}
function bar(parent, value, max, width) {
  const track = parent.addStack()
  track.size = new Size(width, 6)
  track.cornerRadius = 3
  track.backgroundColor = C.track
  track.layoutHorizontally()
  const fill = track.addStack()
  const filled = Math.max(1, width * Math.min(1, max > 0 ? value / max : 0))
  fill.size = new Size(filled, 6)
  fill.cornerRadius = 3
  fill.backgroundColor = C.accent
  fill.addSpacer()
  track.addSpacer(width - filled)
}
function button(parent, text, url, main) {
  const b = parent.addStack()
  if (url) b.url = url
  b.backgroundColor = main ? C.accent : C.chip
  b.cornerRadius = 10
  b.setPadding(8, 12, 8, 12)
  label(b, text, 13, { color: main ? C.onAccent : C.text, bold: true })
  return b
}
// Scriptable 1.8 on iOS 17 has widget buttons: the tap runs this script and reloads the widget.
// setAction keeps our own look. Older versions open the Shortcut instead.
const canTap = (w) => typeof w.addButton === 'function'
let hasButton = false // a url on the widget overrides Run Script, so a widget with a real button gets none
function ateButton(w, row) {
  if (!canTap(w)) return void button(row, 'Ate it', runs(SHORTCUT.ate), true)
  hasButton = true
  if (typeof row.setAction !== 'function') return void row.addButton('Ate it', { id: 'ate' })
  button(row, 'Ate it', null, true).setAction('Ate it', { id: 'ate' })
}
// Widgets can't animate a tap, so the redraw makes it obvious: a filled badge with what just happened.
function badge(parent, d) {
  const b = parent.addStack()
  b.centerAlignContent()
  b.backgroundColor = d.noteOk ? C.accent : C.chip
  b.cornerRadius = 9
  b.setPadding(2, 7, 2, 9)
  const color = d.noteOk ? C.onAccent : C.text
  icon(b, d.noteOk ? 'checkmark' : 'exclamationmark.triangle.fill', 11, color)
  b.addSpacer(5)
  label(b, d.note, 12, { color, bold: true })
}
// Stacked can't tell a widget to redraw, but the widget's own buttons can: Undo right after a tap, otherwise refresh.
function sideButton(w, row, d, small) {
  if (!canTap(w) || typeof row.setAction !== 'function') return
  hasButton = true
  const id = d.canUndo ? 'undo' : 'refresh', name = d.canUndo ? 'Undo' : 'Refresh'
  if (d.canUndo && !small) return void button(row, name, null).setAction(name, { id })
  const b = row.addStack()
  b.backgroundColor = C.chip
  b.cornerRadius = 10
  b.setPadding(8, 10, 8, 10)
  icon(b, d.canUndo ? 'arrow.uturn.backward' : 'arrow.clockwise', 16, C.text)
  b.setAction(name, { id })
}
// The arc is dots along a circle (Scriptable paths have no arcs). The track is one stroke, so its see-through color doesn't pile up.
function ring(share, px, line, on, off) {
  const d = new DrawContext()
  d.size = new Size(px, px)
  d.opaque = false
  d.respectScreenScale = true
  const steps = 180, r = (px - line) / 2
  d.setStrokeColor(off)
  d.setLineWidth(line)
  d.strokeEllipse(new Rect(line / 2, line / 2, px - line, px - line))
  d.setFillColor(on)
  for (let i = 0; i < Math.round(steps * Math.min(1, Math.max(0, share))); i++) {
    const a = (i / steps) * 2 * Math.PI - Math.PI / 2
    d.fillEllipse(new Rect(px / 2 + r * Math.cos(a) - line / 2, px / 2 + r * Math.sin(a) - line / 2, line, line))
  }
  return d.getImage()
}
const nextMeal = (d) => d.food.meals.find((m) => m.meal === d.food.next)
const noMeal = (d) => (d.food.meals.length ? 'No more meals today' : 'No meals planned')
const share = (d) => (d.food.targets.protein > 0 ? d.food.eaten.protein / d.food.targets.protein : 0)

// "Lv 4" and a small XP bar, pushed to the right end of a row
function xp(row, d, width) {
  if (!d.level) return
  row.addSpacer()
  label(row, 'Lv ' + d.level.n, 12, { bold: true })
  row.addSpacer(6)
  bar(row, d.level.into, d.level.need, width)
}
const toGo = (d) => `${num(d.level.need - d.level.into)} XP to level ${d.level.n + 1}`

const VIEWS = {
  today(w, d) {
    const m = nextMeal(d)
    const top = w.addStack()
    top.topAlignContent()
    const left = top.addStack()
    left.layoutVertically()
    label(left, m ? 'Next: ' + m.title.toLowerCase() : 'Meals', 12, { color: C.quiet })
    label(left, m ? m.name : noMeal(d), 16, { bold: true, lines: 2 })
    top.addSpacer() // pushes the bars to the right edge
    const right = top.addStack()
    right.layoutVertically()
    right.size = new Size(112, 0)
    for (const [name, k, unit] of [['Protein', 'protein', ' g'], ['Calories', 'cal', '']]) {
      label(right, `${name} ${num(d.food.eaten[k])}/${num(d.food.targets[k])}${unit}`, 11, { color: C.quiet })
      right.addSpacer(3)
      bar(right, d.food.eaten[k], d.food.targets[k], 112)
      if (k === 'protein') right.addSpacer(6)
    }
    w.addSpacer()
    const c = d.money.availableCents
    const status = WORKOUT[d.workout.status] + '  ·  ' + dollars(c) + (c === null ? '' : c < 0 ? ' over' : ' left')
    const line = w.addStack()
    line.centerAlignContent()
    if (d.note) badge(line, d)
    else label(line, status, 12)
    xp(line, d, 44)
    w.addSpacer(d.note ? 5 : 8)
    const row = w.addStack()
    row.spacing = 8
    if (m) ateButton(w, row)
    button(row, 'Spent', runs(SHORTCUT.spend))
    button(row, 'Weight', runs(SHORTCUT.weight))
    sideButton(w, row, d)
    row.addSpacer()
  },
  meals(w, d) {
    const head = w.addStack()
    head.centerAlignContent()
    label(head, 'Today', 18, { bold: true })
    xp(head, d, 70)
    const totals = `${num(d.food.eaten.cal)} of ${num(d.food.targets.cal)} cal, ${num(d.food.eaten.protein)} of ${num(d.food.targets.protein)} g protein`
    if (d.note) badge(w, d)
    else label(w, totals, 12, { color: C.quiet })
    w.addSpacer(d.note ? 6 : 10)
    if (!d.food.meals.length) label(w, 'No meals planned. Open Stacked to plan your week.', 14, { lines: 3 })
    for (const m of d.food.meals) {
      const row = w.addStack()
      row.centerAlignContent()
      icon(row, m.eaten ? 'checkmark.circle.fill' : 'circle', 20, m.eaten ? C.accent : C.quiet)
      row.addSpacer(10)
      const t = row.addStack()
      t.layoutVertically()
      label(t, m.title, 11, { color: C.quiet })
      label(t, m.name, 14, { color: m.eaten ? C.quiet : C.text, bold: m.meal === d.food.next })
      row.addSpacer()
      w.addSpacer(7)
    }
    w.addSpacer()
    const row = w.addStack()
    row.spacing = 8
    if (nextMeal(d)) ateButton(w, row)
    sideButton(w, row, d)
    row.addSpacer()
  },
  meal(w, d) {
    const m = nextMeal(d)
    label(w, m ? m.title : 'Meals', 12, { color: C.quiet })
    w.addSpacer(2)
    label(w, m ? m.name : noMeal(d), 17, { bold: true, lines: m && canTap(w) ? 2 : 3 }) // the button needs the third line
    w.addSpacer()
    if (m) {
      if (d.note) badge(w, d)
      else label(w, `${num(m.cal)} cal, ${num(m.protein)} g protein`, 11, { color: C.quiet })
      if (canTap(w)) {
        w.addSpacer(4)
        const row = w.addStack()
        row.spacing = 8
        ateButton(w, row)
        sideButton(w, row, d, true)
      } else {
        w.addSpacer(2)
        label(w, 'Tap when eaten', 12, { color: C.accent, bold: true })
        w.url = runs(SHORTCUT.ate)
      }
    } else if (canTap(w)) {
      if (d.note) badge(w, d)
      w.addSpacer(4)
      sideButton(w, w.addStack(), d, true)
    }
  },
  workout(w, d) {
    label(w, 'Workout', 12, { color: C.quiet })
    w.addSpacer(2)
    label(w, WORKOUT[d.workout.status], 18, { bold: true, lines: 2 })
    w.addSpacer()
    const dots = w.addStack()
    dots.spacing = 6
    for (let i = 0; i < d.workout.goal; i++) {
      const s = dots.addStack()
      s.size = new Size(16, 16)
      s.cornerRadius = 8
      s.backgroundColor = i < d.workout.doneThisWeek ? C.accent : C.track
      s.addSpacer()
    }
    w.addSpacer(6)
    label(w, `${d.workout.doneThisWeek} of ${d.workout.goal} this week`, 12)
  },
  level(w, d) {
    label(w, 'Level', 12, { color: C.quiet })
    if (!d.level) return void label(w, 'Open Stacked to start earning XP.', 14, { lines: 3 })
    label(w, String(d.level.n), 34, { bold: true })
    label(w, d.level.name, 14, { bold: true })
    w.addSpacer()
    bar(w, d.level.into, d.level.need, 116)
    w.addSpacer(5)
    label(w, toGo(d), 11, { color: C.quiet })
    if (d.streak > 0) label(w, `${d.streak} week streak`, 11, { color: C.accent, bold: true })
  },
  money(w, d) {
    const c = d.money.availableCents
    label(w, c !== null && c < 0 ? 'Over budget' : 'Left this week', 12, { color: C.quiet })
    w.addSpacer(2)
    label(w, dollars(c), c === null ? 18 : 28, { bold: true })
    w.addSpacer()
    label(w, 'Tap to log spending', 12, { color: C.accent, bold: true, lines: 2 })
    w.url = runs(SHORTCUT.spend)
  },
  protein(w, d) {
    const row = w.addStack()
    row.addSpacer()
    const s = row.addStack()
    s.size = new Size(96, 96) // the smallest small widget has 116pt of height, ring and caption included
    s.layoutVertically()
    s.backgroundImage = ring(share(d), 96, 10, new Color('#e8650f'), new Color('#888888', 0.3))
    s.addSpacer()
    for (const [text, size, opts] of [[num(d.food.eaten.protein) + ' g', 22, { bold: true }], [`of ${num(d.food.targets.protein)} g`, 11, { color: C.quiet }]]) {
      const line = s.addStack()
      line.size = new Size(96, 0)
      line.addSpacer()
      label(line, text, size, opts)
      line.addSpacer()
    }
    s.addSpacer()
    row.addSpacer()
    w.addSpacer(4)
    label(w, 'Protein', 12, { color: C.quiet }).centerAlignText()
  },
}

// Lock screen: iOS picks the color, so nothing here sets one.
const LOCK = {
  accessoryCircular(w, d) {
    w.setPadding(0, 0, 0, 0) // the default padding leaves no room for the ring
    w.addAccessoryWidgetBackground = true
    const row = w.addStack() // stacks start at the left edge, so spacers center the ring
    row.addSpacer()
    const s = row.addStack()
    s.size = new Size(58, 58)
    s.centerAlignContent()
    s.backgroundImage = ring(share(d), 58, 6, new Color('#ffffff'), new Color('#ffffff', 0.25))
    s.addSpacer()
    label(s, num(d.food.eaten.protein) + 'g', 14, { color: null, bold: true })
    s.addSpacer()
    row.addSpacer()
  },
  accessoryRectangular(w, d, view) {
    w.setPadding(0, 0, 0, 0)
    const m = nextMeal(d), c = d.money.availableCents
    const [title, main] = view === 'money' ? [c !== null && c < 0 ? 'Over budget' : 'Left this week', dollars(c)] : view === 'workout' ? ['Workout', `${WORKOUT[d.workout.status]}, ${d.workout.doneThisWeek} of ${d.workout.goal}`] : view === 'level' && d.level ? [`Level ${d.level.n}, ${d.level.name}`, toGo(d)] : [m ? m.title : 'Meals', m ? m.name : noMeal(d)]
    label(w, title, 12, { color: null })
    label(w, main, 15, { color: null, bold: true, lines: 2 })
  },
  accessoryInline(w, d, view) {
    const m = nextMeal(d), c = d.money.availableCents
    label(w, view === 'money' ? `${dollars(c)} ${c === null ? '' : c < 0 ? 'over' : 'left'}`.trim() : view === 'workout' ? WORKOUT[d.workout.status] : view === 'level' && d.level ? `Level ${d.level.n}, ${toGo(d)}` : m ? m.name : noMeal(d), 14, { color: null })
  },
}
const DEFAULT = { small: 'meal', medium: 'today', large: 'meals', extraLarge: 'meals', extraLargePortrait: 'meals' }

function build(d, family, wanted) {
  hasButton = false
  const w = new ListWidget()
  const view = Object.hasOwn(VIEWS, wanted) ? wanted : null // not 'constructor' and friends
  if (LOCK[family]) LOCK[family](w, d, view)
  else {
    w.backgroundColor = C.bg
    // today and meals need more room than a small widget has
    const v = family === 'small' && (view === 'today' || view === 'meals') ? 'meal' : family === 'medium' && view === 'meals' ? 'today' : (view ?? DEFAULT[family] ?? 'meal')
    VIEWS[v](w, d)
  }
  return w
}
function message(text, family) {
  const w = new ListWidget()
  const setup = text.includes('Scriptable')
  // lock screen: tiny, and a background or text color would turn into a blob
  if (family === 'accessoryCircular') {
    w.addAccessoryWidgetBackground = true
    w.setPadding(0, 0, 0, 0)
    label(w, setup ? 'Open app' : 'Offline', 12, { color: null, bold: true }).centerAlignText()
  } else if (family === 'accessoryInline') label(w, setup ? 'Open Scriptable' : 'Stacked offline', 14, { color: null })
  else if (family === 'accessoryRectangular') {
    w.setPadding(0, 0, 0, 0)
    label(w, text, 12, { color: null, lines: 4 })
  } else {
    w.backgroundColor = C.bg
    label(w, 'Stacked', 15, { bold: true })
    w.addSpacer(4)
    label(w, text, 12, { color: C.quiet, lines: 5 })
  }
  return w
}

async function askKey(problem) {
  const a = new Alert()
  a.title = 'Your Stacked key'
  a.message = `${problem ? problem + ' ' : ''}Paste the key you use in Shortcuts. It is stored in your iPhone's Keychain.`
  const clip = (Pasteboard.paste() || '').match(KEY_SHAPE)
  a.addTextField('stk_...', clip ? clip[0] : '')
  a.addAction('Save')
  a.addCancelAction('Cancel')
  if ((await a.presentAlert()) === -1) return null
  const key = (a.textFieldValue(0).match(KEY_SHAPE) || [])[0]
  if (!key) return askKey("That doesn't look like a key.")
  Keychain.set(KEY, key)
  return key
}

// Fresh data, or today's last answer when offline. Throws text meant for the screen.
async function load(origin, key) {
  const fm = FileManager.local(), file = fm.joinPath(fm.documentsDirectory(), 'stacked-data.json'), date = new Date().toDateString()
  const req = new Request(origin + '/api/quick/widget')
  req.headers = { Authorization: 'Bearer ' + key }
  req.timeoutInterval = 15
  let text = null
  try {
    text = await req.loadString()
  } catch {
    // offline: fall through to the saved copy
  }
  const status = req.response && req.response.statusCode
  if (status === 401) throw new Error('KEY')
  if (status === 200) {
    try {
      const data = JSON.parse(text)
      if (data.food) {
        fm.writeString(file, JSON.stringify({ date, data }))
        return data
      }
    } catch {
      // a wifi sign-in page, not our data
    }
  }
  try {
    const saved = fm.fileExists(file) && JSON.parse(fm.readString(file))
    if (saved && saved.date === date) return { ...saved.data, offline: true }
  } catch {
    // unreadable copy: same as none
  }
  throw new Error("Couldn't load. Check your connection.")
}

// The widget is drawn again by a separate run after a tap, so what happened is left in a file for it.
const noteFile = (fm) => fm.joinPath(fm.documentsDirectory(), 'stacked-note.json')
async function send(origin, key, action) {
  const req = new Request(origin + '/api/quick/' + action)
  req.method = 'POST'
  req.headers = { Authorization: 'Bearer ' + key }
  req.timeoutInterval = 10
  let reply = ''
  try {
    reply = await req.loadString()
  } catch {
    // offline: the status check below covers it
  }
  const saved = req.response && req.response.statusCode === 200
  const status = req.response && req.response.statusCode
  // every tap leaves a line, so it's clear the button worked
  const text = saved ? (reply.startsWith('Already') ? 'Already marked' : reply.split(/[:.]/)[0].replace('After-school snack', 'Snack')) : status === 401 ? 'Key problem' : `Couldn't save${status ? ` (${status})` : ''}`
  leaveNote(text, saved, saved && action === 'ate')
}
function leaveNote(text, ok, undo) {
  const fm = FileManager.local()
  fm.writeString(noteFile(fm), JSON.stringify({ at: Date.now(), text, ok, undo }))
}
// { text, ok } for 2 minutes after a tap, { undo } for 10
function lastTap() {
  const fm = FileManager.local()
  try {
    const n = fm.fileExists(noteFile(fm)) && JSON.parse(fm.readString(noteFile(fm))), age = n ? Date.now() - n.at : Infinity
    return { text: age < 2 * 60e3 ? n.text : '', ok: !!(n && n.ok), undo: age < 10 * 60e3 && !!n.undo }
  } catch {
    return { text: '', ok: false, undo: false } // unreadable file: no line
  }
}

const PREVIEWS = [['Today (medium)', 'today', 'medium', 'presentMedium'], ['Meals (large)', 'meals', 'large', 'presentLarge'], ['Meal (small)', 'meal', 'small', 'presentSmall'], ['Workout (small)', 'workout', 'small', 'presentSmall'], ['Level (small)', 'level', 'small', 'presentSmall'], ['Money (small)', 'money', 'small', 'presentSmall'], ['Protein (small)', 'protein', 'small', 'presentSmall']]

module.exports.run = async (origin) => {
  const action = args.widgetAction?.id // the widget's own buttons, null on a normal refresh
  const tapped = ['ate', 'undo', 'refresh'].includes(action)
  const inApp = config.runsInApp && !tapped
  let key = Keychain.contains(KEY) ? Keychain.get(KEY) : null
  if (!key && inApp) key = await askKey()
  let data = null, problem = 'Open Scriptable and tap this script once to add your key.'
  if (key && (action === 'ate' || action === 'undo')) await send(origin, key, action)
  while (key && !data) {
    try {
      data = await load(origin, key)
      if (action === 'refresh') leaveNote(data.offline ? 'Offline' : 'Updated ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), !data.offline, false)
      const last = lastTap()
      data.note = last.text
      data.noteOk = last.ok
      data.canUndo = last.undo && data.food.meals.some((m) => m.eaten)
    } catch (e) {
      const wrong = e.message === 'KEY'
      problem = wrong ? 'Your key stopped working. Open Scriptable and tap this script to add the new one.' : lastTap().text || e.message
      if (wrong && !tapped) Keychain.remove(KEY) // the redraw after a tap finds out and says why
      key = wrong && inApp ? await askKey('That key did not work.') : null
    }
  }
  if (inApp) {
    if (!data) return message(problem, null).presentSmall()
    const a = new Alert()
    a.title = 'Preview a widget'
    for (const [name] of PREVIEWS) a.addAction(name)
    a.addCancelAction('Done')
    const i = await a.presentSheet()
    if (i >= 0) await build(data, PREVIEWS[i][2], PREVIEWS[i][1])[PREVIEWS[i][3]]()
    return Script.complete()
  }
  const w = data ? build(data, config.widgetFamily, (args.widgetParameter || '').trim().toLowerCase()) : message(problem, config.widgetFamily)
  if (!w.url && !hasButton) w.url = origin
  w.refreshAfterDate = new Date(Date.now() + (lastTap().text ? 2 : 15) * 60 * 1000)
  if (!tapped || config.widgetFamily) Script.setWidget(w)
  Script.complete()
}
