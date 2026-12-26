'use client'

import { useState, useTransition } from 'react'
import { saveMatches } from './actions'
import { ask, type Reply } from './ask'
import BookingCode, { type BookingSettings } from './BookingCode'
import type { BookedMatch } from '@/lib/bet-codes'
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
  /** Only the owner can open booking codes and save matches. Null for visitors. */
  owner: { today: string; booking: BookingSettings } | null
}

/** A match from a booking code also has its own date and a note with what was booked. */
interface Entry extends TypedMatch {
  date?: string
  note?: string
}

interface Checked extends Entry {
  chance: number | null
  verdict: string
  color: string
}

function fromBooking({ name, pick, odds, kickoff }: BookedMatch): Entry {
  const time = kickoff && new Date(kickoff).toLocaleString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
  })
  return { line: name, name, odds, date: kickoff?.slice(0, 10), note: `Booked: ${pick}${time ? ` · ${time} UTC` : ''}` }
}

export default function MatchChecker({ intercept, slope, todaysChances, owner }: Props) {
  const [text, setText] = useState('')
  const [booked, setBooked] = useState<BookedMatch[]>([])
  const [showAll, setShowAll] = useState(false)
  /** Ticks changed by hand. Without a change, the best 10 are ticked. */
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const [chosenDate, setChosenDate] = useState<string | null>(null)
  const [reply, setReply] = useState<Reply | null>(null)
  const [saving, startSaving] = useTransition()

  const check = (match: Entry): Checked => {
    if (!match.odds) {
      const verdict = match.note ? 'No home, draw and away odds found for this match.' : 'Add the three odds: home, draw, away.'
      return { ...match, chance: null, verdict, color: AMBER }
    }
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

  const typed = parseMatches(text)
  const entries = [...booked.map(fromBooking), ...typed].map(check)
  const results = [...entries].sort((a, b) => (b.chance ?? -1) - (a.chance ?? -1))
  const canSave = (r: Checked) => r.chance !== null && r.name !== ''
  const isTicked = (r: Checked, place: number) => canSave(r) && (ticks[r.name] ?? place < MAX_PICKS)
  const ticked = new Set(results.filter(isTicked))

  const date = chosenDate ?? owner?.today ?? ''
  const save = () =>
    startSaving(async () => {
      const chosen = entries.filter((r) => ticked.has(r)).map((r) => ({ name: r.name, odds: r.odds, date: r.date ?? date }))
      const answer = await ask(() => saveMatches(chosen))
      setReply(answer)
      if (!answer.ok) return
      // Typed lines that could not be saved stay, so they can be corrected.
      setText(entries.filter((r) => !r.note && !canSave(r) && !r.line.includes('\n')).map((r) => r.line).join('\n'))
      setBooked([])
      setTicks({})
    })

  return (
    <>
      {owner && (
        <BookingCode settings={owner.booking} onOpen={(matches) => { setBooked(matches); setTicks({}); setReply(null) }} />
      )}

      <div className="rounded-xl p-4 sm:p-6 mb-6" style={card}>
        <label htmlFor="matches" className="block font-semibold mb-1">Your matches</label>
        <p id="matches-help" className="text-sm mb-3" style={{ color: 'var(--radar-muted)' }}>
          Paste matches from your bookmaker’s page, as many as you like. Or type one per line: the teams, then the odds
          for home win, draw and away win.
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

      {text.trim() !== '' && results.length === 0 && (
        <p className="text-sm mb-6" style={{ color: AMBER }}>
          No matches found yet. Each match needs two teams and three odds: home, draw, away.
        </p>
      )}

      {results.length > 0 && (
        <ul className="rounded-xl overflow-hidden mb-6" style={card} aria-live="polite">
          {results.slice(0, showAll ? undefined : MAX_PICKS).map((r, i) => (
            <li
              key={`${i}-${r.name}`}
              className="flex items-center gap-4 px-4 sm:px-5 py-3"
              style={i > 0 ? { borderTop: '1px solid var(--radar-border)' } : undefined}
            >
              <label className="flex-1 min-w-0 flex items-center gap-3">
                {owner && (
                  <input
                    type="checkbox"
                    disabled={!canSave(r)}
                    checked={isTicked(r, i)}
                    onChange={(e) => setTicks({ ...ticks, [r.name]: e.target.checked })}
                    className="w-5 h-5 flex-shrink-0"
                    style={{ accentColor: GREEN }}
                  />
                )}
                <span className="min-w-0">
                  <span className="block font-semibold text-sm sm:text-base break-words">{r.name || r.line}</span>
                  <span className="block text-sm" style={{ color: r.color }}>{r.verdict}</span>
                  {r.note && <span className="block text-xs mt-0.5" style={{ color: 'var(--radar-muted)' }}>{r.note}</span>}
                </span>
              </label>
              {r.chance !== null && (
                <div className="text-right flex-shrink-0">
                  <p className="text-xl font-bold tabular-nums" style={{ color: r.color }}>{Math.round(r.chance * 100)}%</p>
                  <p className="text-xs" style={{ color: 'var(--radar-muted)' }}>draw chance</p>
                </div>
              )}
            </li>
          ))}
          {results.length > MAX_PICKS && (
            <li style={{ borderTop: '1px solid var(--radar-border)' }}>
              <button type="button" onClick={() => setShowAll(!showAll)} className="w-full px-4 py-3 text-sm" style={{ color: GREEN }}>
                {showAll ? `Show only the best ${MAX_PICKS}` : `Show all ${results.length} matches`}
              </button>
            </li>
          )}
        </ul>
      )}

      {owner && results.length > 0 && (
        <form
          className="rounded-xl px-4 sm:px-5 py-4 mb-6 flex flex-wrap items-center gap-3 text-sm"
          style={card}
          onSubmit={(e) => { e.preventDefault(); save() }}
        >
          {typed.length > 0 && (
            <>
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
            </>
          )}
          <button
            type="submit"
            disabled={saving || ticked.size === 0}
            className="px-4 py-2 rounded font-medium disabled:opacity-50"
            style={{ background: 'rgba(0,255,135,0.1)', color: GREEN, border: '1px solid rgba(0,255,135,0.3)' }}
          >
            {saving ? 'Saving…' : ticked.size === 1 ? 'Save 1 match' : `Save ${ticked.size} matches`}
          </button>
          {!results.every(canSave) && (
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
