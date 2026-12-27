import Link from 'next/link'
import { notFound } from 'next/navigation'
import { clock, longDate } from '@/lib/dates'
import { leagueOf } from '@/lib/leagues'
import { getMatch } from '@/lib/queries'
import Footer from '@/app/components/Footer'

export const dynamic = 'force-dynamic'

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const found = await getMatch(id)
  if (!found) notFound()

  const { match, pick } = found
  const league = leagueOf(match.league)
  const percent = (p: number) => Math.round(p * 100)

  const tiles = [
    ...(pick ? [{ label: 'Draw chance', value: `${percent(pick.draw_chance)}%` }, { label: 'Our rank', value: `#${pick.rank}` }] : []),
    { label: 'Draw odds', value: match.draw_odds.toFixed(2) },
  ]
  const tip = pick?.tip_chance != null && { goals: pick.tip_goals, chance: pick.tip_chance, isRight: pick.tip_right }
  const market = [
    { label: `${match.home_team} win`, chance: match.fair_home, odds: match.home_odds, color: '#6b7a8d' },
    { label: 'Draw', chance: match.fair_draw, odds: match.draw_odds, color: '#00ff87' },
    { label: `${match.away_team} win`, chance: match.fair_away, odds: match.away_odds, color: '#6b7a8d' },
  ]
  const card = { background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }

  return (
    <div className="min-h-screen" style={{ background: 'var(--radar-bg)' }}>
      <header className="border-b px-4 sm:px-6 py-4" style={{ borderColor: 'var(--radar-border)', background: 'var(--radar-surface)' }}>
        <Link href="/" className="text-sm no-underline" style={{ color: 'var(--radar-green)' }}>← Back to picks</Link>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8 sm:py-10">
        <div className="rounded-xl p-6 sm:p-8 mb-6 text-center" style={card}>
          <p className="text-xs mb-3" style={{ color: 'var(--radar-muted)' }}>
            {league.flag} {league.name}, {league.country} · {longDate(match.match_date)}, {clock(match.kickoff)} UTC
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold mb-6">
            {match.home_team} <span className="font-normal" style={{ color: 'var(--radar-muted)' }}>vs</span> {match.away_team}
          </h1>
          {match.status === 'finished' && (
            <p className="text-lg font-semibold mb-6" style={{ color: match.is_draw ? '#00ff87' : 'var(--radar-text)' }}>
              Final score {match.home_goals}–{match.away_goals}{match.is_draw ? ' · Draw ✓' : ''}
            </p>
          )}
          <div className="grid gap-3 sm:gap-4" style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}>
            {tiles.map((t) => (
              <div key={t.label} className="rounded-lg p-4" style={{ background: 'var(--radar-bg)' }}>
                <p className="text-2xl font-bold">{t.value}</p>
                <p className="text-xs mt-1" style={{ color: 'var(--radar-muted)' }}>{t.label}</p>
              </div>
            ))}
          </div>
        </div>

        {tip && (
          <div className="rounded-xl p-6 mb-6" style={card}>
            <h2 className="font-semibold mb-1">
              Correct score: <span style={{ color: '#00ff87' }}>{tip.goals}–{tip.goals}</span>
              {tip.isRight != null && (tip.isRight ? ' ✓' : ' ✗')}
            </h2>
            <p className="text-sm" style={{ color: '#a8b3c2' }}>
              The chance of exactly this score is {percent(tip.chance)}%.{' '}
              {tip.goals === 0
                ? 'Few goals are scored in this league, so 0–0 is its most common draw.'
                : '1–1 is the most common draw in leagues like this one.'}
            </p>
          </div>
        )}

        <div className="rounded-xl p-6 mb-6" style={card}>
          <h2 className="font-semibold mb-1">What the bookmakers say</h2>
          <p className="text-sm mb-4" style={{ color: 'var(--radar-muted)' }}>
            {match.books === 1
              ? 'Price of one bookmaker, with its profit margin removed.'
              : `Middle price of ${match.books} bookmakers, with their profit margin removed.`}
          </p>
          {market.map((m) => (
            <div key={m.label} className="mb-4">
              <div className="flex justify-between text-sm mb-1 gap-4">
                <span>{m.label} <span style={{ color: 'var(--radar-muted)' }}>at {m.odds.toFixed(2)}</span></span>
                <span className="font-semibold">{percent(m.chance)}%</span>
              </div>
              <div className="confidence-bar">
                <div className="confidence-bar-fill" style={{ width: `${percent(m.chance)}%`, background: m.color }} />
              </div>
            </div>
          ))}
          {pick && (
            <p className="text-sm" style={{ color: '#a8b3c2' }}>
              Our draw chance of {percent(pick.draw_chance)}% starts from the bookmakers’ {percent(match.fair_draw)}% and is
              corrected by what past results have taught the model.
            </p>
          )}
        </div>

        <p className="text-xs text-center" style={{ color: 'var(--radar-muted)' }}>
          Even our best picks miss about two times out of three. Always gamble responsibly.
        </p>
      </main>
      <Footer />
    </div>
  )
}
