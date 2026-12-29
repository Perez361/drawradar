import Link from 'next/link'
import Footer from './components/Footer'
import Header from './components/Header'
import PickCard from './components/PickCard'
import TrackRecord from './components/TrackRecord'
import { addDays, clock, longDate, utcDate } from '@/lib/dates'
import type { PickRow } from '@/lib/db'
import { LEAGUES } from '@/lib/leagues'
import { getDay, getLastGoodRun, getLastPickDate, getTrackRecord } from '@/lib/queries'

// Always read the database, so new picks show up as soon as they are saved.
export const dynamic = 'force-dynamic'

const SECTIONS = [
  { title: 'Best 3', note: 'The most likely draws, at most 2 from one league', from: 1, to: 3 },
  { title: 'Best 5', note: 'The three above, plus these two', from: 4, to: 5 },
  { title: 'Top 10', note: 'The five above, plus these', from: 6, to: 10 },
]

async function load(wantTomorrow: boolean) {
  const today = utcDate()
  const tomorrow = addDays(today, 1)
  const [todays, tomorrows, record, lastRun] = await Promise.all([
    getDay(today),
    getDay(tomorrow),
    getTrackRecord(),
    getLastGoodRun(),
  ])

  const hasTomorrow = tomorrows.picks.length > 0
  let date = wantTomorrow && hasTomorrow ? tomorrow : today
  let day = date === tomorrow ? tomorrows : todays
  // Nothing for today yet: show the latest picks we have instead of an empty page.
  if (!day.picks.length) {
    const fallback = hasTomorrow ? tomorrow : await getLastPickDate(today)
    if (fallback) {
      date = fallback
      day = fallback === tomorrow ? tomorrows : await getDay(fallback)
    }
  }
  return { today, tomorrow, date, ...day, hasTomorrow, hasToday: todays.picks.length > 0, record, lastRun, now: Date.now() }
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { day } = await searchParams
  let data: Awaited<ReturnType<typeof load>> | null = null
  try {
    data = await load(day === 'tomorrow')
  } catch (error) {
    console.error('[home]', error)
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--radar-bg)' }}>
      <Header />
      <main className="max-w-4xl mx-auto px-4 py-8 sm:py-10">
        {data ? <Picks {...data} /> : <Notice title="Picks are not available right now" text="Please try again in a few minutes." />}
        <HowItWorks />
      </main>
      <Footer />
    </div>
  )
}

function Picks({ today, tomorrow, date, picks, matchesChecked, hasToday, hasTomorrow, record, lastRun, now }: NonNullable<Awaited<ReturnType<typeof load>>>) {
  const title = date === today ? 'Today’s draw picks' : date === tomorrow ? 'Tomorrow’s draw picks' : 'Latest draw picks'
  const finished = picks.filter((p) => p.outcome === 'draw' || p.outcome === 'no_draw')

  return (
    <>
      <p className="text-sm mb-1" style={{ color: 'var(--radar-muted)' }}>{longDate(date)}</p>
      <h1 className="text-2xl sm:text-3xl font-bold mb-2 tracking-tight">{title}</h1>
      {picks.length > 0 && (
        <p className="text-sm mb-5" style={{ color: 'var(--radar-muted)' }}>
          Chosen from {matchesChecked} matches.
          {finished.length > 0 && ` ${finished.filter((p) => p.outcome === 'draw').length} of ${finished.length} finished so far were draws.`}
          {lastRun?.finished_at && ` Updated ${clock(lastRun.finished_at)} UTC.`}
        </p>
      )}

      {hasToday && hasTomorrow && (
        <div className="flex gap-2 mb-6">
          <DayTab href="/" active={date === today}>Today</DayTab>
          <DayTab href="/?day=tomorrow" active={date === tomorrow}>Tomorrow</DayTab>
        </div>
      )}

      {picks.length === 0 ? (
        <Notice title="No picks yet" text="New picks are added every night around 23:00 UTC, and checked again in the morning." />
      ) : (
        SECTIONS.map((s) => (
          <Section key={s.title} title={s.title} note={s.note} picks={picks.filter((p) => p.rank >= s.from && p.rank <= s.to)} now={now} />
        ))
      )}
      {picks.length > 0 && picks.length < 10 && (
        <p className="text-sm mb-8" style={{ color: 'var(--radar-muted)' }}>
          Quiet day: only {picks.length} {picks.length === 1 ? 'match was' : 'matches were'} likely enough to pick.
        </p>
      )}

      <div className="flex items-baseline justify-between mt-10 mb-3">
        <h2 className="font-semibold">How our picks have done</h2>
        <Link href="/history" className="text-sm" style={{ color: 'var(--radar-green)' }}>See every pick →</Link>
      </div>
      <TrackRecord record={record} />
    </>
  )
}

function Section({ title, note, picks, now }: { title: string; note: string; picks: PickRow[]; now: number }) {
  if (!picks.length) return null
  return (
    <section className="mb-8">
      <div className="flex items-baseline gap-3 mb-3">
        <h2 className="text-lg font-bold" style={{ color: 'var(--radar-green)' }}>{title}</h2>
        <p className="text-xs" style={{ color: 'var(--radar-muted)' }}>{note}</p>
      </div>
      <div className="flex flex-col gap-3">
        {picks.map((p) => <PickCard key={p.match_id} pick={p} now={now} />)}
      </div>
    </section>
  )
}

function DayTab({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className="px-4 py-1.5 rounded text-sm font-medium"
      style={{
        background: active ? 'rgba(0,255,135,0.12)' : 'var(--radar-surface)',
        color: active ? 'var(--radar-green)' : 'var(--radar-muted)',
        border: `1px solid ${active ? 'rgba(0,255,135,0.3)' : 'var(--radar-border)'}`,
      }}
    >
      {children}
    </Link>
  )
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div
      className="rounded-xl p-10 text-center"
      style={{ background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }}
    >
      <p className="text-lg mb-2">{title}</p>
      <p className="text-sm" style={{ color: 'var(--radar-muted)' }}>{text}</p>
    </div>
  )
}

function HowItWorks() {
  const steps = [
    `We collect bookmakers’ prices for ${Object.keys(LEAGUES).length} leagues, plus the leagues around the world that usually have the most draws.`,
    'We remove the bookmakers’ profit margin to find the real chance of a draw.',
    'We correct that with what past results have taught us, including leagues that draw more than their odds say.',
    'The 10 most likely draws become the Top 10, with at most 3 from one league. The best of those make the Best 5 and Best 3.',
    'Each of the Best 3 also gets a correct score: 0–0 in leagues with few goals, and 1–1 in all others.',
  ]
  return (
    <section
      id="how-it-works"
      className="mt-12 rounded-xl p-6"
      style={{ background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }}
    >
      <h2 className="font-semibold mb-4">How it works</h2>
      <ol className="list-decimal pl-5 flex flex-col gap-2 text-sm" style={{ color: '#a8b3c2' }}>
        {steps.map((s) => <li key={s}>{s}</li>)}
      </ol>
      <p className="text-sm mt-4" style={{ color: '#a8b3c2' }}>
        Draws are hard to predict. In a test on four full past seasons, 31% of our Top 10 picks and 33% of our
        Best 3 were draws. For a random match it is about 26%. A correct score is much harder still: it is right
        about 1 time in 6.
      </p>
    </section>
  )
}
