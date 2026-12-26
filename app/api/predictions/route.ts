// Public JSON with one day's picks: /api/predictions or /api/predictions?date=2026-12-26

import { NextResponse, type NextRequest } from 'next/server'
import { utcDate } from '@/lib/dates'
import { getDay } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const date = req.nextUrl.searchParams.get('date') ?? utcDate()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    return NextResponse.json({ error: 'Use a date like 2026-12-26.' }, { status: 400 })
  }
  try {
    const { picks, matchesChecked } = await getDay(date)
    return NextResponse.json({ date, matchesChecked, picks })
  } catch (error) {
    console.error('[predictions]', error)
    return NextResponse.json({ error: 'Predictions are not available right now.' }, { status: 500 })
  }
}
