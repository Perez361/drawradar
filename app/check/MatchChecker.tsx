'use client'

import { useState, useTransition } from 'react'
import { saveMatches } from './actions'
import { ask, type Reply } from './ask'
import { chanceFromOdds } from '@/lib/draw-model'
import { MAX_PICKS, MIN_DRAW_CHANCE } from '@/lib/picks'
import { parseMatches, type TypedMatch } from '@/lib/typed-matches'

const GREEN = '#00ff87'
const GREY = '#9ca3af'
const AMBER = '#f59e0b'
const RED = '#f87171'
const card = { background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }
const field = { background: 'var(--radar-bg)', border: '1px solid var(--radar-border)', color: 'var(--radar-text)' }

interface Props {
  intercept: number
  slope: number
  todaysChances: number[]
  /** Today's date for the owner, who can save matches. Null for visitors. */
  saveDate: string | null
}

interface Checked extends TypedMatch {
  chance: number | null
  verdict: string
  color: string
}

export default function MatchChecker({ intercept, slope, todaysChances, saveDate }: Props) {
  const [text, setText] = useState('')
  const [chosenDate, setChosenDate] = useState<string | null>(null)
  const [reply, setReply] = useState<Reply | null>(null)
  const [saving, startSaving] = useTransition()

  const check = (match: TypedMatch): Checked => {
    if (!match.odds) return { ...match, chance: null, verdict: 'Add the three odds: home, draw, away.', color: AMBER }
    const chance = chanceFromOdds({ intercept, slope }, match.odds)
    if (chance === null) {
      return { ...match, chance, verdict: 'These odds do not fit together. Check for a typing mistake.', color: AMBER }
    }
    if (chance < MIN_DRAW_CHANCE) return { ...match, chance, verdict: 'Less likely than an average match', color: GREY }
    const rank = todaysChances.filter((c) => c > chance).length + 1
    if (!todaysChances.length) return { ...match, chance, verdict: 'More likely than an average match', color: GREEN }
    return rank <= MAX_PICKS
      ? { ...match, chance, verdict: `Would be number ${rank} in today’s picks`, color: GREEN }
      : { ...match, chance, verdict: 'Not strong enough for today’s Top 10', color: GREY }
  }

  const typed = parseMatches(text).map(check)
  const results = [...typed].sort((a, b) => (b.chance ?? -1) - (a.chance ?? -1))
  const canSave = (r: Checked) => r.chance !== null && r.name !== ''
  const ready = typed.filter(canSave).length

  const date = chosenDate ?? saveDate ?? ''
  const save = () =>
    startSaving(async () => {
      const answer = await ask(() => saveMatches(date, text))
      setReply(answer)
      // Lines that could not be saved stay, so they can be corrected.
      if (answer.ok) setText(typed.filter((r) => !canSave(r)).map((r) => r.line).join('\n'))
    })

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
          onChange={(e) => { setText(e.target.value); setReply(null) }}
          spellCheck={false}
          placeholder={'Kotoko vs Hearts of Oak 2.30 2.80 3.40\nAl Ahly vs Zamalek 2.10 2.95 3.70'}
          className="w-full rounded px-3 py-2 text-base sm:text-sm"
          style={field}
        />
      </div>

      {results.length > 0 && (
        <ul className="rounded-xl overflow-hidden mb-6" style={card} aria-live="polite">
          {results.map((r, i) => (
            <li
              key={`${i}-${r.line}`}
              className="flex items-center gap-4 px-4 sm:px-5 py-3"
              style={i > 0 ? { borderTop: '1px solid var(--radar-border)' } : undefined}
            >
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm sm:text-base break-words">{r.name || 'Your match'}</p>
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

      {saveDate !== null && results.length > 0 && (
        <form
          className="rounded-xl px-4 sm:px-5 py-4 mb-6 flex flex-wrap items-center gap-3 text-sm"
          style={card}
          onSubmit={(e) => { e.preventDefault(); save() }}
        >
          <label htmlFor="match-day" className="font-semibold">Match day</label>
          <input
            id="match-day"
            type="date"
            required
            value={date}
            onChange={(e) => setChosenDate(e.target.value)}
            className="rounded px-3 py-2 text-base sm:text-sm"
            style={{ ...field, colorScheme: 'dark' }}
          />
          <button
            type="submit"
            disabled={saving || ready === 0}
            className="px-4 py-2 rounded font-medium disabled:opacity-50"
            style={{ background: 'rgba(0,255,135,0.1)', color: GREEN, border: '1px solid rgba(0,255,135,0.3)' }}
          >
            {saving ? 'Saving…' : ready === 1 ? 'Save 1 match' : `Save ${ready} matches`}
          </button>
          {ready < results.length && (
            <p style={{ color: 'var(--radar-muted)' }}>To be saved, a match needs both teams and all three odds.</p>
          )}
        </form>
      )}

      {reply?.message && (
        <p role="status" className="text-sm mb-6" style={{ color: reply.ok ? GREEN : RED }}>{reply.message}</p>
      )}
    </>
  )
}
