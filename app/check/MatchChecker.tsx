'use client'

import { useState } from 'react'
import { combineBookmakers, predictDraw } from '@/lib/draw-model'
import { parseMatches, type TypedMatch } from '@/lib/parse-odds'
import { MAX_PICKS, MIN_DRAW_CHANCE } from '@/lib/picks'

const GREEN = '#00ff87'
const GREY = '#9ca3af'
const AMBER = '#f59e0b'
const card = { background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }

interface Props {
  intercept: number
  slope: number
  todaysChances: number[]
}

interface Checked {
  name: string
  chance: number | null
  verdict: string
  color: string
}

export default function MatchChecker({ intercept, slope, todaysChances }: Props) {
  const [text, setText] = useState('')

  const check = ({ name, odds }: TypedMatch): Checked => {
    if (!odds) return { name, chance: null, verdict: 'Add the three odds: home, draw, away.', color: AMBER }
    const market = combineBookmakers([odds])
    if (!market) {
      return { name, chance: null, verdict: 'These odds do not fit together. Check for a typing mistake.', color: AMBER }
    }
    // The league is not known here, so only the overall model is used.
    const chance = predictDraw({ intercept, slope, leagues: {} }, market.fairDraw, '')
    if (chance < MIN_DRAW_CHANCE) return { name, chance, verdict: 'Less likely than an average match', color: GREY }
    const rank = todaysChances.filter((c) => c > chance).length + 1
    if (!todaysChances.length) return { name, chance, verdict: 'More likely than an average match', color: GREEN }
    return rank <= MAX_PICKS
      ? { name, chance, verdict: `Would be number ${rank} in today’s picks`, color: GREEN }
      : { name, chance, verdict: 'Not strong enough for today’s Top 10', color: GREY }
  }

  const results = parseMatches(text).map(check).sort((a, b) => (b.chance ?? -1) - (a.chance ?? -1))

  return (
    <>
      <div className="rounded-xl p-4 sm:p-6 mb-6" style={card}>
        <label htmlFor="matches" className="block font-semibold mb-1">Your matches</label>
        <p id="matches-help" className="text-sm mb-3" style={{ color: 'var(--radar-muted)' }}>
          One match per line: the teams, then the odds for home win, draw and away win.
        </p>
        <textarea
          id="matches"
          aria-describedby="matches-help"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          placeholder={'Kotoko vs Hearts of Oak 2.30 2.80 3.40\nAl Ahly vs Zamalek 2.10 2.95 3.70'}
          className="w-full rounded px-3 py-2 text-base sm:text-sm"
          style={{ background: 'var(--radar-bg)', border: '1px solid var(--radar-border)', color: 'var(--radar-text)' }}
        />
      </div>

      {results.length > 0 && (
        <ul className="rounded-xl overflow-hidden mb-6" style={card} aria-live="polite">
          {results.map((r, i) => (
            <li
              key={`${i}-${r.name}`}
              className="flex items-center gap-4 px-4 sm:px-5 py-3"
              style={i > 0 ? { borderTop: '1px solid var(--radar-border)' } : undefined}
            >
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm sm:text-base break-words">{r.name}</p>
                <p className="text-sm" style={{ color: r.color }}>{r.verdict}</p>
              </div>
              {r.chance !== null && (
                <div className="text-right flex-shrink-0">
                  <p className="text-xl font-bold tabular-nums" style={{ color: r.color }}>{Math.round(r.chance * 100)}%</p>
                  <p className="text-xs" style={{ color: 'var(--radar-muted)' }}>draw chance</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="text-sm" style={{ color: 'var(--radar-muted)' }}>
        An average match is a draw about 26% of the time, and even strong picks miss about two times out of three.
        Matches you check here are not saved and do not count in our track record.
      </p>
    </>
  )
}
