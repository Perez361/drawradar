import type { Metadata } from 'next'
import Link from 'next/link'
import Footer from '../components/Footer'
import Header from '../components/Header'
import { DayTab, Notice } from '../components/parts'
import { betHint, betInfo } from '@/lib/bets'
import { addDays, clock, longDate, utcDate } from '@/lib/dates'
import type { TicketGameRow, TicketRecord } from '@/lib/db'
import { leagueOf } from '@/lib/leagues'
import { getTicketDays, getTicketRecord, type TicketDay } from '@/lib/queries'
import { TARGETS, ticketOutcome, totalChance, totalOdds } from '@/lib/tickets'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Tickets — DrawRadar' }

const GREEN = '#00ff87'
const RED = '#f87171'
const GREY = '#9ca3af'
const card = { background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }

async function load() {
  const [days, record] = await Promise.all([getTicketDays(), getTicketRecord()])
  return { days, record, now: Date.now() }
}

export default async function TicketsPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { day } = await searchParams
  let data: Awaited<ReturnType<typeof load>> | null = null
  try {
    data = await load()
  } catch (error) {
    console.error('[tickets]', error)
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--radar-bg)' }}>
      <Header />
      <main className="max-w-4xl mx-auto px-4 py-8 sm:py-10">
        {data ? (
          <Tickets {...data} wantTomorrow={day === 'tomorrow'} />
        ) : (
          <Notice title="Tickets are not available right now" text="Please try again in a few minutes." />
        )}
        <HowItWorks />
      </main>
      <Footer />
    </div>
  )
}

function Tickets({ days, record, now, wantTomorrow }: Awaited<ReturnType<typeof load>> & { wantTomorrow: boolean }) {
  const today = utcDate(new Date(now))
  const tomorrow = addDays(today, 1)
  const has = (date: string) => days.some((d) => d.date === date)
  const date = has(tomorrow) && (wantTomorrow || !has(today)) ? tomorrow : today
  const shown = days.find((d) => d.date === date)
  const earlier = days.filter((d) => d.date < today)

  return (
    <>
      <p className="text-sm mb-1" style={{ color: 'var(--radar-muted)' }}>{longDate(date)}</p>
      <h1 className="text-2xl sm:text-3xl font-bold mb-2 tracking-tight">{date === today ? 'Today’s' : 'Tomorrow’s'} tickets</h1>
      <p className="text-sm mb-5" style={{ color: 'var(--radar-muted)' }}>
        Wins, double chance, goals and handicaps, but no draws. A ticket can still change until its first game starts.
      </p>
      {has(today) && has(tomorrow) && (
        <div className="flex gap-2 mb-6">
          <DayTab href="/tickets" active={date === today}>Today</DayTab>
          <DayTab href="/tickets?day=tomorrow" active={date === tomorrow}>Tomorrow</DayTab>
        </div>
      )}

      {shown ? (
        <div className="grid gap-4 md:grid-cols-2">
          {shown.tickets.map((t) => <TicketCard key={t.target} {...t} now={now} />)}
        </div>
      ) : (
        <Notice title="No tickets yet" text="New tickets are added every night around 23:00 UTC, and checked again in the morning." />
      )}
      {shown && shown.tickets.length < TARGETS.length && (
        <p className="text-sm mt-4" style={{ color: 'var(--radar-muted)' }}>
          There were not enough good games for {TARGETS.filter((t) => !shown.tickets.some((s) => s.target === t)).join(' and ')} odds.
        </p>
      )}

      <h2 className="font-semibold mt-10 mb-3">How our tickets have done</h2>
      <Record record={record} />

      {earlier.length > 0 && <h2 className="font-semibold mt-10 mb-3">Earlier tickets</h2>}
      {earlier.map((d) => <EarlierDay key={d.date} {...d} />)}
    </>
  )
}

function TicketCard({ target, games, now }: { target: number; games: TicketGameRow[]; now: number }) {
  const outcome = ticketOutcome(games)
  return (
    <section className="rounded-xl p-4 sm:p-5" style={card}>
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <h2 className="text-lg font-bold" style={{ color: GREEN }}>{target} odds</h2>
        <p className="text-sm tabular-nums" style={{ color: GREY }}>
          total {totalOdds(games).toFixed(2)} · {Math.round(100 * totalChance(games))}% chance
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {games.map((g) => <Game key={g.match_id} game={g} now={now} />)}
      </ul>
      {outcome && <p className="mt-3 text-sm font-semibold" style={{ color: outcomeColor(outcome) }}>{OUTCOMES[outcome]}</p>}
    </section>
  )
}

const OUTCOMES = { won: '✓ Ticket won', lost: '✗ Ticket lost', void: 'Not played' }
const outcomeColor = (outcome: 'won' | 'lost' | 'void') => (outcome === 'won' ? GREEN : outcome === 'lost' ? RED : GREY)

function Game({ game, now }: { game: TicketGameRow; now: number }) {
  const league = leagueOf(game.league)
  const hint = betHint(game.bet)
  const result =
    game.outcome === 'void' ? 'Postponed'
    : game.outcome ? `${game.outcome === 'won' ? '✓' : '✗'} ${game.home_goals}–${game.away_goals}`
    : Date.parse(game.kickoff) <= now ? 'Result pending'
    : null
  return (
    <li>
      <Link href={`/match/${game.match_id}`} className="block rounded-lg p-3 no-underline hover:bg-white/5" style={{ background: 'var(--radar-bg)' }}>
        <p className="text-xs mb-1" style={{ color: 'var(--radar-muted)' }}>
          {clock(game.kickoff)} UTC · {league.flag} {league.name}, {league.country}
        </p>
        <p className="text-sm">{game.home_team} <span style={{ color: 'var(--radar-muted)' }}>vs</span> {game.away_team}</p>
        <p className="text-sm font-semibold mt-1 flex justify-between gap-3">
          <span>{betInfo(game.bet).label(game.home_team, game.away_team)}</span>
          <span className="tabular-nums">{game.odds.toFixed(2)}</span>
        </p>
        {hint && <p className="text-xs mt-0.5" style={{ color: 'var(--radar-muted)' }}>{hint}</p>}
        {result && (
          <p className="text-sm font-semibold mt-1" style={{ color: game.outcome ? outcomeColor(game.outcome) : GREY }}>{result}</p>
        )}
      </Link>
    </li>
  )
}

function Record({ record }: { record: TicketRecord[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
      {TARGETS.map((target) => {
        const r = record.find((row) => row.target === target)
        return (
          <div key={target} className="rounded-xl p-3 sm:p-5 text-center" style={card}>
            <p className="text-xs font-semibold" style={{ color: 'var(--radar-muted)' }}>{target} odds</p>
            <p className="text-2xl font-bold my-1 tabular-nums" style={{ color: GREEN }}>{r ? `${Math.round((100 * r.won) / r.settled)}%` : '–'}</p>
            <p className="text-xs" style={{ color: 'var(--radar-muted)' }}>
              {r ? `${r.won} of ${r.settled} won` : 'No results yet'}
              {r && <span className="block">expected {Math.round(100 * r.expected)}%</span>}
            </p>
          </div>
        )
      })}
    </div>
  )
}

function EarlierDay({ date, tickets }: TicketDay) {
  return (
    <section className="rounded-xl mb-5 overflow-hidden" style={card}>
      <h3 className="px-4 py-3 font-semibold" style={{ borderBottom: '1px solid var(--radar-border)' }}>{longDate(date)}</h3>
      <ul>
        {tickets.map(({ target, games }) => {
          const outcome = ticketOutcome(games)
          return (
            <li key={target} className="flex gap-3 px-4 py-2 text-sm">
              <span className="w-14 flex-shrink-0" style={{ color: 'var(--radar-muted)' }}>{target} odds</span>
              <span className="flex-1 min-w-0">
                {games.map((g) => (
                  <span key={g.match_id} className="block">
                    {betInfo(g.bet).label(g.home_team, g.away_team)}{' '}
                    {['goals', 'both score'].includes(betInfo(g.bet).kind) && (
                      <span style={{ color: 'var(--radar-muted)' }}>({g.home_team} vs {g.away_team}) </span>
                    )}
                    <span className="whitespace-nowrap" style={{ color: g.outcome ? outcomeColor(g.outcome) : GREY }}>
                      {g.outcome === 'void' ? 'postponed' : g.outcome ? `${g.outcome === 'won' ? '✓' : '✗'} ${g.home_goals}–${g.away_goals}` : ''}
                    </span>
                  </span>
                ))}
              </span>
              <span className="font-semibold text-right" style={{ color: outcome ? outcomeColor(outcome) : GREY }}>
                {outcome === 'won' ? 'Won' : outcome === 'lost' ? 'Lost' : outcome === 'void' ? 'Not played' : 'Waiting'}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function HowItWorks() {
  const steps = [
    'We take the bookmakers’ odds of every match we look up, and remove their profit margin.',
    'We do that for wins, double chance, over 1.5 and 2.5 goals, a team to score, both teams to score, and handicaps. Then we look for bets with a high chance for their odds.',
    'We combine 3 or 4 different kinds of bets, until the total odds are close to 2, 3, 4 or 5. No game is in two tickets.',
  ]
  return (
    <section className="mt-12 rounded-xl p-6" style={card}>
      <h2 className="font-semibold mb-4">How it works</h2>
      <ol className="list-decimal pl-5 flex flex-col gap-2 text-sm" style={{ color: '#a8b3c2' }}>
        {steps.map((s) => <li key={s}>{s}</li>)}
      </ol>
      <p className="text-sm mt-4" style={{ color: '#a8b3c2' }}>
        In a test on 716 past match days, the tickets won this often: 45% with 2 odds, 29% with 3, 21% with 4 and
        18% with 5. For most bets we had to estimate the old odds. If a day has too few odds, a ticket only has teams
        to win. The odds at your bookmaker can be a little different.
      </p>
    </section>
  )
}
