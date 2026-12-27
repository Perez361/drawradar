import Link from 'next/link'
import { clock } from '@/lib/dates'
import type { PickRow } from '@/lib/db'
import { leagueOf } from '@/lib/leagues'

const GREEN = '#00ff87'
const RED = '#f87171'
const GREY = '#9ca3af'

function resultOf(pick: PickRow, now: number): { text: string; color: string } | null {
  const score = `${pick.home_goals}–${pick.away_goals}`
  if (pick.outcome === 'draw') return { text: `✓ ${score} draw`, color: GREEN }
  if (pick.outcome === 'no_draw') return { text: `✗ ${score}`, color: RED }
  if (pick.outcome === 'void') return { text: 'Postponed', color: GREY }
  if (Date.parse(pick.kickoff) <= now) return { text: 'Result pending', color: GREY }
  return null
}

/** The correct score we tip for the Best 3, and later whether it was right. */
function ScoreTip({ pick }: { pick: PickRow }) {
  if (pick.tip_goals == null || pick.tip_chance == null) return null
  const isRight = pick.tip_right
  return (
    <p
      className="inline-block mt-2 px-2.5 py-1 rounded text-xs sm:text-sm tabular-nums"
      style={{ background: 'rgba(0,255,135,0.08)', border: '1px solid rgba(0,255,135,0.25)', color: '#a8b3c2' }}
    >
      Correct score{' '}
      <strong style={{ color: isRight === false ? RED : GREEN }}>{pick.tip_goals}–{pick.tip_goals}</strong>
      {isRight == null ? ` · ${Math.round(pick.tip_chance * 100)}%` : isRight ? ' ✓ right' : ' ✗ wrong'}
    </p>
  )
}

export default function PickCard({ pick, now }: { pick: PickRow; now: number }) {
  const league = leagueOf(pick.league)
  const result = resultOf(pick, now)
  const strong = pick.rank <= 3

  return (
    <Link
      href={`/match/${pick.match_id}`}
      className="prediction-card flex items-center gap-3 sm:gap-4 rounded-xl p-4 sm:p-5 no-underline"
      style={{
        background: strong ? 'var(--radar-surface-2)' : 'var(--radar-surface)',
        border: `1px solid ${strong ? 'rgba(0,255,135,0.12)' : 'var(--radar-border)'}`,
      }}
    >
      <span className={`w-10 sm:w-14 text-center flex-shrink-0 text-xl sm:text-2xl font-bold tabular-nums ${strong ? `rank-${pick.rank}` : 'text-gray-400'}`}>
        #{pick.rank}
      </span>

      <div className="flex-1 min-w-0">
        <p className="text-xs mb-1" style={{ color: 'var(--radar-muted)' }}>
          {clock(pick.kickoff)} UTC · {league.flag} {league.name}, {league.country}
        </p>
        <p className="font-semibold text-sm sm:text-base">
          {pick.home_team} <span style={{ color: 'var(--radar-muted)' }}>vs</span> {pick.away_team}
        </p>
        {result && (
          <p className="text-sm font-semibold mt-1" style={{ color: result.color }}>{result.text}</p>
        )}
        <ScoreTip pick={pick} />
      </div>

      <div className="text-right flex-shrink-0">
        <p className="text-xl sm:text-2xl font-bold tabular-nums" style={{ color: GREEN }}>
          {Math.round(pick.draw_chance * 100)}%
        </p>
        <p className="text-xs" style={{ color: 'var(--radar-muted)' }}>draw chance</p>
        <p className="text-xs mt-1 tabular-nums" style={{ color: GREY }}>odds {pick.draw_odds.toFixed(2)}</p>
      </div>
    </Link>
  )
}
