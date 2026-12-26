'use client'

import { useActionState } from 'react'
import { openCode } from './actions'
import { ask, type Reply } from './ask'
import type { BookedMatch } from '@/lib/bet-codes'

const card = { background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }
const field = { background: 'var(--radar-bg)', border: '1px solid var(--radar-border)', color: 'var(--radar-text)' }
const DASHBOARD = 'https://managebetcodes.app/dashboard/api'

export interface BookingSettings {
  /** False until BET_CODES_API_KEY is set. */
  isReady: boolean
  countries: Array<{ code: string; name: string }>
  /** The owner's own country, if SportyBet is there. */
  country: string
}

/** Opens a SportyBet booking code and hands over the matches in it. */
export default function BookingCode({ settings, onOpen }: { settings: BookingSettings; onOpen: (matches: BookedMatch[]) => void }) {
  const [problem, submit, busy] = useActionState(async (_: string, form: FormData) => {
    const reply: Reply & { matches?: BookedMatch[] } = await ask(() =>
      openCode(String(form.get('code')), String(form.get('country'))),
    )
    if (reply.matches) onOpen(reply.matches)
    return reply.message
  }, '')

  return (
    <form className="rounded-xl p-4 sm:p-6 mb-6" style={card} action={submit}>
      <label htmlFor="code" className="block font-semibold mb-1">SportyBet code</label>
      {settings.isReady ? (
        <>
          <p className="text-sm mb-3" style={{ color: 'var(--radar-muted)' }}>
            Enter a booking code, or paste the link SportyBet shares, to see how likely each match is to end in a draw.
            Each code uses 1 of your Manage Bet Codes credits.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              id="code"
              name="code"
              required
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="flex-1 min-w-[9rem] rounded px-3 py-2 text-base sm:text-sm"
              style={field}
            />
            <select
              name="country"
              aria-label="Country"
              required
              defaultValue={settings.country}
              className="rounded px-3 py-2 text-base sm:text-sm"
              style={field}
            >
              <option value="" disabled>Country</option>
              {settings.countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded text-sm font-medium disabled:opacity-50"
              style={{ background: 'rgba(0,255,135,0.1)', color: '#00ff87', border: '1px solid rgba(0,255,135,0.3)' }}
            >
              {busy ? 'Opening…' : 'Show matches'}
            </button>
          </div>
        </>
      ) : (
        <p className="text-sm" style={{ color: 'var(--radar-muted)' }}>
          To open booking codes here, create a key at <a href={DASHBOARD} className="underline">managebetcodes.app</a> and add it
          in Vercel → Settings → Environment Variables as BET_CODES_API_KEY. Then redeploy.
        </p>
      )}
      {problem && <p role="alert" className="text-sm mt-3" style={{ color: '#f87171' }}>{problem}</p>}
    </form>
  )
}
