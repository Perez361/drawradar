'use client'

import { useEffect, useEffectEvent, useRef, useState, useTransition } from 'react'
import { preferOurOdds, saveMatches } from './actions'
import { ask, type Reply } from './ask'
import BookingCode, { type CodeSettings } from './BookingCode'
import { NoReaderError, readPictures, takeSharedPictures } from './read-pictures'
import { readBooking, readFound } from '@/lib/booking'
import { chanceFromOdds } from '@/lib/draw-model'
import { MAX_PICKS, MIN_DRAW_CHANCE } from '@/lib/picks'
import { parseMatches, type TypedMatch } from '@/lib/typed-matches'

const GREEN = '#00ff87'
const GREY = '#9ca3af'
const AMBER = '#f59e0b'
const RED = '#f87171'
const card = { background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }
const field = { background: 'var(--radar-bg)', border: '1px solid var(--radar-border)', color: 'var(--radar-text)' }
const button = { background: 'rgba(0,255,135,0.1)', color: GREEN, border: '1px solid rgba(0,255,135,0.3)' }

interface Props {
  intercept: number
  slope: number
  todaysChances: number[]
  /** Today's date for the owner, who can save matches. Null for visitors. */
  saveDate: string | null
  codes: CodeSettings
}

interface Checked extends TypedMatch {
  chance: number | null
  verdict: string
  color: string
}

/** Booked matches with our own odds where we have them, and what to say about that. */
async function withOurOdds(booked: string[]): Promise<{ lines: string[]; about: string }> {
  const lines = await preferOurOdds(booked).catch(() => booked)
  const ours = lines.filter((line, i) => line !== booked[i]).length
  // A bet on something else says nothing about a draw, and SportyBet's odds stop counting at kick-off.
  const without = lines.filter((line) => !/ \d+\.\d{2}$/.test(line)).length
  const about = [
    ours && ` For ${ours} of them we used our own odds, for home, draw and away.`,
    without && ` ${without} still ${without === 1 ? 'needs' : 'need'} the draw odds.`,
  ]
  return { lines, about: about.filter(Boolean).join('') }
}

export default function MatchChecker({ intercept, slope, todaysChances, saveDate, codes }: Props) {
  const [text, setText] = useState('')
  const [showAll, setShowAll] = useState(false)
  /** Ticks changed by hand. Without a change, the best 10 are ticked. */
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const [chosenDate, setChosenDate] = useState<string | null>(null)
  const [reply, setReply] = useState<Reply | null>(null)
  const [saving, startSaving] = useTransition()
  const [pictureNote, setPictureNote] = useState<Reply | null>(null)
  const [reading, startReading] = useTransition()
  const picturesRef = useRef<HTMLLabelElement>(null)

  const check = (match: TypedMatch): Checked => {
    if (!match.odds) return { ...match, chance: null, verdict: 'Add the draw odds, or all three.', color: AMBER }
    const chance = chanceFromOdds({ intercept, slope }, match.odds)
    if (chance === null) {
      return { ...match, chance, verdict: 'These odds do not fit together. Check for a typing mistake.', color: AMBER }
    }
    if (chance < MIN_DRAW_CHANCE) return { ...match, chance, verdict: 'Less likely than an average match', color: GREY }
    // Less than half a percentage point apart counts as equal.
    const rank = todaysChances.filter((c) => c - chance > 0.005).length + 1
    if (!todaysChances.length) return { ...match, chance, verdict: 'More likely than an average match', color: GREEN }
    return rank <= MAX_PICKS
      ? { ...match, chance, verdict: `Would be number ${rank} in today’s picks`, color: GREEN }
      : { ...match, chance, verdict: 'Not strong enough for today’s Top 10', color: GREY }
  }

  const typed = parseMatches(text).map(check)
  const results = [...typed].sort((a, b) => (b.chance ?? -1) - (a.chance ?? -1))
  const canSave = (r: Checked) => r.chance !== null && r.name !== ''
  const isTicked = (r: Checked, place: number) => canSave(r) && (ticks[r.name] ?? place < MAX_PICKS)
  const ticked = new Set(results.filter(isTicked))

  /** Adds booked matches to the list, and returns what to say about their odds. */
  const addMatches = async (booked: string[]) => {
    const { lines, about } = await withOurOdds(booked)
    // Two screenshots of one slip can show the same match.
    setText((before) => [...new Set([...before.trim().split('\n'), ...lines])].filter(Boolean).join('\n'))
    return about
  }

  const openPictures = (pictures: Blob[]) =>
    startReading(async () => {
      setReply(null)
      try {
        const { lines, isExact } = readBooking(await readPictures(pictures))
        if (!lines.length) throw new Error('No booked matches in this picture')
        const read = `Read ${lines.length === 1 ? '1 match' : `${lines.length} matches`}`
        const check =
          isExact === null
            ? '. Please compare the odds with your picture.'
            : isExact
              ? '. The odds match SportyBet’s total.'
              : ', but the odds do not match SportyBet’s total. A match may be missing or misread, so please compare them with your picture.'
        setPictureNote({ ok: isExact !== false, message: `${read}${check}${await addMatches(lines)}` })
      } catch (error) {
        console.error('[check]', error)
        const message =
          error instanceof NoReaderError
            ? 'The text reader could not be downloaded. Check your connection and try again.'
            : 'No booked matches found. Use the picture SportyBet makes when you share a booking, or a screenshot of the slip.'
        setPictureNote({ ok: false, message })
      }
    })

  const openFound = (text: string) =>
    startReading(async () => {
      try {
        const { lines, code, failed } = readFound(text)
        const count = lines.length === 1 ? '1 match' : `${lines.length} matches`
        const source = code ? `from ${code}` : 'in your SportyBet slip'
        const about = lines.length ? await addMatches(lines) : ''
        if (failed) {
          const others = lines.length ? ` The ${count} below ${lines.length === 1 ? 'is' : 'are'} ${source}.` : ''
          return setPictureNote({ ok: false, message: `SportyBet did not open ${failed}. It may be wrong or expired.${others}` })
        }
        const none = 'There are no football games in your SportyBet slip. Tap the bookmark while SportyBet shows the games.'
        setPictureNote({ ok: lines.length > 0, message: lines.length ? `Found ${count} ${source}.${about}` : none })
      } catch (error) {
        console.error('[check]', error)
        setPictureNote({ ok: false, message: 'SportyBet must have changed something, so its games could not be read. Add a screenshot of them instead.' })
      }
    })

  const openShared = useEffectEvent((pictures: Blob[]) => {
    if (!pictures.length) return
    picturesRef.current?.scrollIntoView()
    openPictures(pictures)
  })
  const openAddress = useEffectEvent(() => {
    const found = location.hash.match(/^#slip=(.+)/)?.[1]
    if (!found) return
    history.replaceState(null, '', location.pathname)
    picturesRef.current?.scrollIntoView()
    openFound(decodeURIComponent(found))
  })
  // Pictures from an Android phone's share menu are waiting when this page opens. The games that the
  // bookmark on an iPhone found are in the address.
  useEffect(() => {
    openAddress()
    takeSharedPictures().then(openShared)
    addEventListener('hashchange', openAddress)
    return () => removeEventListener('hashchange', openAddress)
  }, [])

  const date = chosenDate ?? saveDate ?? ''
  const save = () =>
    startSaving(async () => {
      const chosen = typed.filter((r) => ticked.has(r)).map(({ name, odds }) => ({ name, odds }))
      const answer = await ask(() => saveMatches(date, chosen))
      setReply(answer)
      if (!answer.ok) return
      // Typed lines that could not be saved stay, so they can be corrected.
      setText(typed.filter((r) => !canSave(r) && !r.line.includes('\n')).map((r) => r.line).join('\n'))
      setTicks({})
      setPictureNote(null)
    })

  return (
    <>
      <BookingCode settings={codes} onMatches={addMatches} />
      <div className="rounded-xl p-4 sm:p-6 mb-6" style={card}>
        <label htmlFor="matches" className="block font-semibold mb-1">Your matches</label>
        <p id="matches-help" className="text-sm mb-3" style={{ color: 'var(--radar-muted)' }}>
          Add a booking picture or screenshots of your slip. Or type one match per line: the teams, then the draw odds.
          You can also paste a list from a bookmaker’s page.
        </p>
        <label
          ref={picturesRef}
          className="inline-block px-4 py-2 mb-3 rounded text-sm font-medium cursor-pointer focus-within:outline scroll-mt-4"
          style={{ ...button, opacity: reading ? 0.5 : 1 }}
        >
          {reading ? 'Reading the picture…' : 'Add booking picture'}
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={reading}
            className="sr-only"
            onChange={(e) => {
              const pictures = [...(e.target.files ?? [])]
              // Without this, adding the same picture again would do nothing.
              e.target.value = ''
              if (pictures.length) openPictures(pictures)
            }}
          />
        </label>
        {pictureNote && !reading && (
          <p role="status" className="text-sm mb-3" style={{ color: pictureNote.ok ? GREEN : AMBER }}>{pictureNote.message}</p>
        )}
        <textarea
          id="matches"
          aria-describedby="matches-help"
          rows={6}
          value={text}
          onChange={(e) => { setText(e.target.value); setReply(null); setPictureNote(null) }}
          spellCheck={false}
          placeholder={'Kotoko vs Hearts of Oak 2.80\nAl Ahly vs Zamalek 2.95'}
          className="w-full rounded px-3 py-2 text-base sm:text-sm"
          style={field}
        />
      </div>

      {text.trim() !== '' && results.length === 0 && (
        <p className="text-sm mb-6" style={{ color: AMBER }}>
          No matches found yet. Each match needs two teams and the draw odds.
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
                {saveDate !== null && (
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
            disabled={saving || ticked.size === 0}
            className="px-4 py-2 rounded font-medium disabled:opacity-50"
            style={button}
          >
            {saving ? 'Saving…' : ticked.size === 1 ? 'Save 1 match' : `Save ${ticked.size} matches`}
          </button>
          {!results.every(canSave) && (
            <p style={{ color: 'var(--radar-muted)' }}>To be saved, a match needs both teams and the draw odds.</p>
          )}
        </form>
      )}

      {reply?.message && (
        <p role="status" className="text-sm mb-6" style={{ color: reply.ok ? GREEN : RED }}>{reply.message}</p>
      )}
    </>
  )
}
