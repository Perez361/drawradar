'use client'

import { useEffect, useState, useTransition } from 'react'
import { hasAddon, openWithAddon } from './addon'
import type { Reply } from './ask'
import IphoneBookmark from './IphoneBookmark'
import { bookmarkFor, linkTo, readCode, readSlip, safariLinkTo } from '@/lib/booking'

const card = { background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }
const field = { background: 'var(--radar-bg)', border: '1px solid var(--radar-border)', color: 'var(--radar-text)' }

export interface CodeSettings {
  /** The country of the visitor's SportyBet. */
  country: string
  phone: 'android' | 'iphone' | null
  /** The code in a link that was shared with DrawRadar. */
  shared: string | null
  /** Something the visitor should know when the page opens. */
  message: string
}

interface Props {
  settings: CodeSettings
  /** Adds the matches to the list, and returns what to say about their odds. */
  onMatches: (lines: string[]) => Promise<string>
}

const OPEN = 'Type the code and tap Open in SportyBet.'
/** How to get the games of a code without the add-on. */
const STEPS = {
  android: [OPEN, 'Take a screenshot of the games and tap Share.', 'Choose DrawRadar.'],
  others: [OPEN, 'Take a screenshot of the games.', 'Come back here and tap Add booking picture.'],
}

/**
 * Opens a booking code at SportyBet, because only SportyBet knows its games. With our Chrome add-on the
 * games come back by themselves. Without it, the visitor brings them back.
 */
export default function BookingCode({ settings, onMatches }: Props) {
  const { country, phone, shared } = settings
  const steps = phone === 'android' ? STEPS.android : STEPS.others
  const [withAddon, setWithAddon] = useState(false)
  const [note, setNote] = useState<Reply>({ ok: false, message: settings.message })
  const [opening, startOpening] = useTransition()

  useEffect(() => {
    hasAddon().then(setWithAddon)
  }, [])

  const readWithAddon = async (code: string): Promise<Reply> => {
    const slip = await openWithAddon(code, country)
    if (!slip) return { ok: false, message: 'The add-on did not answer. Reload this page and try again.' }
    try {
      const lines = readSlip(slip)
      if (!lines.length) return { ok: false, message: 'SportyBet has no football games for this code. It may be wrong or expired.' }
      const aboutOdds = await onMatches(lines)
      return { ok: true, message: `Found ${lines.length === 1 ? '1 match' : `${lines.length} matches`}.${aboutOdds}` }
    } catch (error) {
      console.error('[check]', error)
      return { ok: false, message: 'SportyBet must have changed something, so its games could not be read. Add a picture of them below instead.' }
    }
  }

  const open = (typed: string) => {
    const code = readCode(typed)
    if (!code) return setNote({ ok: false, message: 'This is not a SportyBet code. A code looks like B7K2QX.' })
    if (withAddon) {
      setNote({ ok: true, message: '' })
      return startOpening(async () => setNote(await readWithAddon(code)))
    }
    window.open(phone === 'iphone' ? safariLinkTo(code, country) : linkTo(code, country), '_blank', 'noopener')
    setNote({ ok: true, message: `SportyBet is open in another tab. ${steps.slice(1).join(' ')}` })
  }

  return (
    <form className="rounded-xl p-4 sm:p-6 mb-6" style={card} onSubmit={(e) => { e.preventDefault(); open(String(new FormData(e.currentTarget).get('code'))) }}>
      <label htmlFor="code" className="block font-semibold mb-1">SportyBet code</label>
      <div id="code-help" className="text-sm mb-3" style={{ color: 'var(--radar-muted)' }}>
        {withAddon ? (
          'Type a booking code or paste its link, and its games appear below.'
        ) : (
          <ol className="list-decimal pl-5 space-y-1">
            {steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          id="code"
          name="code"
          required
          defaultValue={shared ?? ''}
          aria-describedby="code-help"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className="flex-1 min-w-[8rem] rounded px-3 py-2 text-base sm:text-sm"
          style={field}
        />
        <button
          type="submit"
          disabled={opening}
          className="px-4 py-2 rounded text-sm font-medium disabled:opacity-50"
          style={{ background: 'rgba(0,255,135,0.1)', color: '#00ff87', border: '1px solid rgba(0,255,135,0.3)' }}
        >
          {opening ? 'Waiting for SportyBet…' : withAddon ? 'Show the games' : 'Open in SportyBet'}
        </button>
      </div>
      {note.message && (
        <p role="status" className="text-sm mt-3" style={{ color: note.ok ? '#00ff87' : '#f59e0b' }}>{note.message}</p>
      )}
      {phone === 'iphone' && (
        <IphoneBookmark
          title="Faster: no screenshots, with a bookmark in Safari"
          addressFor={(origin) => bookmarkFor(`${origin}/check`)}
          name="Check a match"
        >
          Then for every code: when SportyBet shows the games, tap the address bar and tap “Check a match”. The games
          come here by themselves.
        </IphoneBookmark>
      )}
      {phone === 'android' && (
        <p className="text-sm mt-3 [@media(display-mode:standalone)]:hidden" style={{ color: 'var(--radar-muted)' }}>
          DrawRadar is not in your share menu yet? Install it once: in Chrome tap ⋮, then Add to Home screen, then Install.
        </p>
      )}
    </form>
  )
}
