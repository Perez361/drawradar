// The daily job, the admin page and the saved matches on /check share one password: CRON_SECRET.
// Vercel sends it automatically with every scheduled run.

import { createHmac } from 'node:crypto'
import { cookies } from 'next/headers'

const NOT_SET = 'CRON_SECRET is not set. Add it in Vercel → Settings → Environment Variables, then redeploy.'
const WRONG = 'Wrong or missing password.'

/** Returns null if the request may continue, or the reason it may not. */
export function refuse(req: Request): { status: number; message: string } | null {
  const secret = process.env.CRON_SECRET
  if (!secret) return process.env.NODE_ENV === 'production' ? { status: 500, message: NOT_SET } : null
  return req.headers.get('authorization') === `Bearer ${secret}` ? null : { status: 401, message: WRONG }
}

// ─── Staying signed in on /check ──────────────────────────────────────────────

const COOKIE = 'drawradar-owner'
const HALF_A_YEAR = 180 * 24 * 3600

/** What the browser keeps. It proves the password was right without containing it. */
const proofOf = (secret: string) => createHmac('sha256', secret).update(COOKIE).digest('hex')

export async function isOwner(): Promise<boolean> {
  const secret = process.env.CRON_SECRET
  return Boolean(secret) && (await cookies()).get(COOKIE)?.value === proofOf(secret!)
}

/** Returns null once signed in, or the reason it did not work. */
export async function signIn(password: string): Promise<string | null> {
  const secret = process.env.CRON_SECRET
  if (!secret) return NOT_SET
  if (password !== secret) return WRONG
  const jar = await cookies()
  jar.set(COOKIE, proofOf(secret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: HALF_A_YEAR,
    path: '/',
  })
  return null
}

export async function signOut(): Promise<void> {
  const jar = await cookies()
  jar.delete(COOKIE)
}
