import { Hono } from 'hono'
import { createAuth, hasUser } from './auth.ts'

const app = new Hono<{ Bindings: Env }>().basePath('/api')

app.on(['GET', 'POST'], '/auth/*', (c) => createAuth(c.env).handler(c.req.raw))

app.get('/setup', async (c) => c.json({ signupOpen: !(await hasUser(c.env.DB)) }))

export default app
