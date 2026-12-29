import { Hono } from 'hono'
import { createAuth, hasUser } from './auth.ts'
import gym from './gym.ts'
import money from './money.ts'
import prefs from './prefs.ts'
import food from './food.ts'
import goals from './goals.ts'
import today from './today.ts'
import achievements from './achievements.ts'
import { quick, quickKey } from './quick.ts'
import progress from './progress.ts'

const app = new Hono<{ Bindings: Env }>().basePath('/api')

app.on(['GET', 'POST'], '/auth/*', (c) => createAuth(c.env).handler(c.req.raw))

app.get('/setup', async (c) => c.json({ signupOpen: !(await hasUser(c.env.DB)) }))
app.route('/money', money)
app.route('/gym', gym)
app.route('/prefs', prefs)
app.route('/progress', progress)
app.route('/food', food)
app.route('/goals', goals)
app.route('/today', today)
app.route('/achievements', achievements)
app.route('/quick-key', quickKey)
app.route('/quick', quick)

export default app
