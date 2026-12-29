import type { MiddlewareHandler } from 'hono'
import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'

export const hasUser = async (db: D1Database) =>
  (await db.prepare('select 1 from "user" limit 1').first()) !== null

// Single-user app: sign-up works until the first account exists, then locks itself.
export const createAuth = (env: Env) =>
  betterAuth({
    database: env.DB,
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    emailAndPassword: { enabled: true },
    // Signed copy of the session in a cookie, so each API call skips two database reads. Trade-off: a session
    // revoked elsewhere keeps working for up to an hour. Logging out on this device clears it at once.
    session: { cookieCache: { enabled: true, maxAge: 60 * 60 } },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/sign-up/email' && (await hasUser(env.DB))) {
          throw new APIError('FORBIDDEN', { message: 'Sign-up is closed.' })
        }
      }),
    },
  })

export const requireUser: MiddlewareHandler<{ Bindings: Env; Variables: { userId: string } }> = async (c, next) => {
  // disableRefresh: only the browser's own session check may renew it, because the new cookie would be lost here
  const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers, query: { disableRefresh: true } })
  if (!session) return c.json({ error: 'Not signed in.' }, 401)
  c.set('userId', session.user.id)
  await next()
}
