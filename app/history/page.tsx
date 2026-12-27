import type { Metadata } from 'next'
import Link from 'next/link'
import Footer from '../components/Footer'
import Header from '../components/Header'
import TrackRecord, { TIER_NAMES } from '../components/TrackRecord'
import { isDate, longDate } from '@/lib/dates'
import type { PickRow } from '@/lib/db'
import { leagueOf } from '@/lib/leagues'
import { TIERS } from '@/lib/picks'
import { getAverageMatch, getHistory, getModelInfo, getTipRecord, getTrackRecord, type HistoryDay } from '@/lib/queries'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Track record — DrawRadar' }

async function load(before?: string) {
  const [record, tips, average, model, history] = await Promise.all([
    getTrackRecord(),
    getTipRecord(),
    getAverageMatch(),
    getModelInfo(),
    getHistory(before && isDate(before) ? before : undefined),
  ])
  return { record, tips, average, model, history }
}

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const { before } = await searchParams
  let data: Awaited<ReturnType<typeof load>> | null = null
  try {
    data = await load(before)
  } catch (error) {
    console.error('[history]', error)
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--radar-bg)' }}>
      <Header />
      <main className="max-w-4xl mx-auto px-4 py-8 sm:py-10">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2 tracking-tight">Track record</h1>
        <p className="text-sm mb-6" style={{ color: 'var(--radar-muted)' }}>
          Every pick we have made, including the misses. The percentage is the draw chance we gave it, and a pick
          is locked when its match kicks off.
        </p>
        {data ? <Record {...data} /> : <p>The track record is not available right now. Please try again in a few minutes.</p>}
      </main>
      <Footer />
    </div>
  )
}

function Record({ record, tips, average, model, history }: Awaited<ReturnType<typeof load>>) {
  const best3 = record.find((r) => r.tier === 3)
  const facts = [
    average.finished > 0 &&
      `Of all ${average.finished.toLocaleString('en-GB')} finished matches we checked, ${Math.round((100 * average.draws) / average.finished)}% were draws. That is the number our picks have to beat.`,
    best3 && best3.days > 0 &&
      `At least one of the Best 3 was a draw on ${best3.days_with_draw} of ${best3.days} days.`,
    tips.settled > 0 &&
      `Correct score of the Best 3: ${tips.right} of ${tips.settled} were right. About 1 in 6 is what we expect.`,
    ...record.map((r) => `${TIER_NAMES[r.tier]}: we expected ${Math.round(100 * r.expected)}% draws and got ${Math.round((100 * r.draws) / r.settled)}%.`),
    model
      ? `The model has learned from ${model.trained_on.toLocaleString('en-GB')} finished matches of its own so far, on top of its starting data.`
      : 'The model is using its starting data. It begins to learn from its own results after about 25 finished matches.',
  ].filter(Boolean) as string[]

  return (
    <>
      <TrackRecord record={record} />
      <ul className="mt-5 mb-10 flex flex-col gap-1.5 text-sm" style={{ color: '#a8b3c2' }}>
        {facts.map((f) => <li key={f}>{f}</li>)}
      </ul>

      {history.days.length === 0 && <p style={{ color: 'var(--radar-muted)' }}>No picks yet.</p>}
      {history.days.map((d) => <Day key={d.date} {...d} />)}

      {history.older && (
        <Link href={`/history?before=${history.older}`} className="text-sm" style={{ color: 'var(--radar-green)' }}>
          Older picks →
        </Link>
      )}
    </>
  )
}

function Day({ date, picks }: HistoryDay) {
  const summary = TIERS.map((tier) => {
    const done = picks.filter((p) => p.rank <= tier && (p.outcome === 'draw' || p.outcome === 'no_draw'))
    return done.length ? `${TIER_NAMES[tier]}: ${done.filter((p) => p.outcome === 'draw').length} of ${done.length}` : null
  }).filter(Boolean)

  return (
    <section
      className="rounded-xl mb-5 overflow-hidden"
      style={{ background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }}
    >
      <div className="px-4 py-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1" style={{ borderBottom: '1px solid var(--radar-border)' }}>
        <h2 className="font-semibold">{longDate(date)}</h2>
        <p className="text-xs" style={{ color: 'var(--radar-muted)' }}>{summary.length ? summary.join(' · ') : 'Waiting for results'}</p>
      </div>
      <ul>
        {picks.map((p) => <Row key={p.match_id} pick={p} />)}
      </ul>
    </section>
  )
}

function Row({ pick }: { pick: PickRow }) {
  const league = leagueOf(pick.league)
  const score = `${pick.home_goals}–${pick.away_goals}`
  const [text, color] =
    pick.outcome === 'draw' ? [`✓ ${score}`, '#00ff87']
    : pick.outcome === 'no_draw' ? [`✗ ${score}`, '#f87171']
    : pick.outcome === 'void' ? ['Postponed', '#9ca3af']
    : ['–', '#9ca3af']

  return (
    <li>
      <Link href={`/match/${pick.match_id}`} className="flex items-center gap-3 px-4 py-2 text-sm no-underline hover:bg-white/5">
        <span className="w-7 tabular-nums" style={{ color: 'var(--radar-muted)' }}>#{pick.rank}</span>
        <span className="flex-1 min-w-0">
          <span title={`${league.name}, ${league.country}`}>{league.flag}</span> {pick.home_team} vs {pick.away_team}
          {pick.tip_goals != null && (
            <span className="block text-xs" style={{ color: pick.tip_right ? '#00ff87' : 'var(--radar-muted)' }}>
              Correct score {pick.tip_goals}–{pick.tip_goals}
              {pick.tip_right == null ? '' : pick.tip_right ? ' ✓' : ' ✗'}
            </span>
          )}
        </span>
        <span className="tabular-nums" style={{ color: 'var(--radar-muted)' }}>{Math.round(pick.draw_chance * 100)}%</span>
        <span className="w-20 text-right font-semibold tabular-nums" style={{ color }}>{text}</span>
      </Link>
    </li>
  )
}
