import { Hono } from 'hono'
import { createAuth, hasUser } from './auth.ts'
import money from './money.ts'

const app = new Hono<{ Bindings: Env }>().basePath('/api')

app.on(['GET', 'POST'], '/auth/*', (c) => createAuth(c.env).handler(c.req.raw))

app.get('/setup', async (c) => c.json({ signupOpen: !(await hasUser(c.env.DB)) }))
app.route('/money', money)

export default app
