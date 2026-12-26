// Everything the admin page needs to show whether the site is set up and working.

import { NextResponse, type NextRequest } from 'next/server'
import { refuse } from '@/lib/auth'
import { addDays, utcDate } from '@/lib/dates'
import { db, must, type RunRow } from '@/lib/db'
import { isCompleteKey } from '@/lib/keys'

export const dynamic = 'force-dynamic'

const SETTINGS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'ODDS_API_KEY',
  'BSD_API_TOKEN',
  'ODDSPAPI_KEY',
  'KICKOFF_API_KEY',
  'GOAL_API_KEY',
  'CRON_SECRET',
] as const

export async function GET(req: NextRequest) {
  const refused = refuse(req)
  if (refused) return NextResponse.json({ message: refused.message }, { status: refused.status })

  const settings = SETTINGS.map((name) => {
    const value = process.env[name] ?? ''
    return { name, set: Boolean(value), complete: isCompleteKey(value) }
  })
  try {
    const today = utcDate()
    const [runs, models, picks] = await Promise.all([
      must(db().from('draw_runs').select('*').order('id', { ascending: false }).limit(10)),
      must(db().from('draw_models').select('version, created_at, trained_on').order('version', { ascending: false }).limit(1)),
      must(db().from('draw_picks').select('pick_date').gte('pick_date', today).lte('pick_date', addDays(today, 1))),
    ])
    return NextResponse.json({
      settings,
      database: { ok: true, message: 'Connected' },
      runs: runs as RunRow[],
      model: models[0] ?? null,
      picksToday: picks.filter((p) => p.pick_date === today).length,
      picksTomorrow: picks.filter((p) => p.pick_date !== today).length,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return NextResponse.json({ settings, database: { ok: false, message }, runs: [], model: null, picksToday: 0, picksTomorrow: 0 })
  }
}
