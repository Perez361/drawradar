// The daily job and the admin page share one password: CRON_SECRET.
// Vercel sends it automatically with every scheduled run.

/** Returns null if the request may continue, or the reason it may not. */
export function refuse(req: Request): { status: number; message: string } | null {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    if (process.env.NODE_ENV !== 'production') return null
    return { status: 500, message: 'CRON_SECRET is not set. Add it in Vercel → Settings → Environment Variables, then redeploy.' }
  }
  if (req.headers.get('authorization') === `Bearer ${secret}`) return null
  return { status: 401, message: 'Wrong or missing password.' }
}
