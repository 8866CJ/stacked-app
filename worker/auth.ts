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
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/sign-up/email' && (await hasUser(env.DB))) {
          throw new APIError('FORBIDDEN', { message: 'Sign-up is closed.' })
        }
      }),
    },
  })
