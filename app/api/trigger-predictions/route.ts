// Runs the daily job.
// Vercel's scheduler always calls this with GET, so GET has to work in production.

import { NextResponse, type NextRequest } from 'next/server'
import { refuse } from '@/lib/auth'
import { runDailyJob } from '@/lib/daily-job'

export const dynamic = 'force-dynamic'
// It normally takes under 30 seconds. The extra room is for days when the odds service is slow.
export const maxDuration = 300

async function handle(req: NextRequest, trigger: 'schedule' | 'admin') {
  const refused = refuse(req)
  if (refused) return NextResponse.json({ ok: false, message: refused.message }, { status: refused.status })

  try {
    const result = await runDailyJob(trigger)
    return NextResponse.json(result, { status: result.ok ? 200 : result.busy ? 409 : 500 })
  } catch (error) {
    // Reached when the job could not even start, for example with a missing setting.
    const message = error instanceof Error ? error.message : String(error)
    console.error('[trigger-predictions]', message)
    return NextResponse.json({ ok: false, message }, { status: 500 })
  }
}

export const GET = (req: NextRequest) => handle(req, 'schedule')
export const POST = (req: NextRequest) => handle(req, 'admin')
