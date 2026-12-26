'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'

interface Run {
  id: number
  started_at: string
  trigger: string
  status: 'running' | 'ok' | 'error'
  message: string
  credits_left: number | null
}

interface Setting {
  name: string
  set: boolean
  /** False for a key that was copied with its dots. */
  complete: boolean
}

interface Status {
  settings: Setting[]
  database: { ok: boolean; message: string }
  runs: Run[]
  model: { version: number; created_at: string; trained_on: number } | null
  picksToday: number
  picksTomorrow: number
}

const STORAGE_KEY = 'drawradar-admin'
const GREEN = '#00ff87'
const RED = '#f87171'
const AMBER = '#f59e0b'
const LABELS = { Worked: GREEN, 'Worked, with a problem': AMBER, Failed: RED, 'Not finished': AMBER }
/** What the site misses without this key. */
const WITHOUT: Record<string, string> = {
  BSD_API_TOKEN: 'Morocco, Tunisia and other extra leagues are left out. ',
  ODDSPAPI_KEY: 'Ghana, Algeria and hundreds of other leagues are left out. ',
  KICKOFF_API_KEY: 'The scores of these leagues come from GOAL API, or use up OddsPapi requests. ',
  GOAL_API_KEY: 'Scores that KickoffAPI does not have use up OddsPapi requests. ',
}
const card = { background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }
const button = { background: 'rgba(0,255,135,0.1)', color: GREEN, border: '1px solid rgba(0,255,135,0.3)' }

function textOf({ name, set, complete }: Setting): string {
  if (set && complete) return name
  const where = 'in Vercel → Settings → Environment Variables, then redeploy.'
  return set
    ? `${name} is not the complete key. ${WITHOUT[name] ?? ''}Copy the full key again and save it ${where}`
    : `${name} is missing. ${WITHOUT[name] ?? ''}Add it ${where}`
}

function labelOf(run: Run): keyof typeof LABELS {
  if (run.status === 'running') return 'Not finished'
  if (run.status === 'error') return 'Failed'
  return run.message.includes('Problem:') ? 'Worked, with a problem' : 'Worked'
}

export default function AdminPage() {
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState<Status | null>(null)
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null)
  const [running, setRunning] = useState(false)

  const check = useCallback(async (secret: string) => {
    try {
      const res = await fetch('/api/admin/status', { headers: { authorization: `Bearer ${secret}` } })
      const body = await res.json()
      if (!res.ok) {
        setStatus(null)
        setMessage({ text: body.message ?? 'Could not load the status.', ok: false })
        return
      }
      sessionStorage.setItem(STORAGE_KEY, secret)
      setStatus(body)
      setMessage(null)
    } catch {
      setMessage({ text: 'Could not reach the server.', ok: false })
    }
  }, [])

  // Stay signed in when the page is reloaded in the same tab.
  useEffect(() => {
    const saved = sessionStorage.getItem(STORAGE_KEY)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) { setPassword(saved); void check(saved) }
  }, [check])

  async function run() {
    setRunning(true)
    setMessage(null)
    let outcome = { text: 'The update did not answer. Check the list below in a minute.', ok: false }
    try {
      const res = await fetch('/api/trigger-predictions', { method: 'POST', headers: { authorization: `Bearer ${password}` } })
      const body = await res.json()
      outcome = { text: body.message ?? res.statusText, ok: Boolean(body.ok) }
    } catch { /* keep the message above */ }
    await check(password)
    setMessage(outcome)
    setRunning(false)
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--radar-bg)' }}>
      <header className="border-b px-4 sm:px-6 py-4 flex items-center gap-4" style={{ borderColor: 'var(--radar-border)', background: 'var(--radar-surface)' }}>
        <Link href="/" className="text-sm" style={{ color: GREEN }}>← Home</Link>
        <h1 className="font-bold">DrawRadar admin</h1>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8 flex flex-col gap-6">
        {!status && (
          <form className="rounded-xl p-6" style={card} onSubmit={(e) => { e.preventDefault(); void check(password) }}>
            <label htmlFor="password" className="block font-semibold mb-1">Password</label>
            <p className="text-sm mb-3" style={{ color: 'var(--radar-muted)' }}>This is the CRON_SECRET value from your Vercel settings.</p>
            <div className="flex gap-2">
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="flex-1 min-w-0 rounded px-3 py-2 text-sm"
                style={{ background: 'var(--radar-bg)', border: '1px solid var(--radar-border)', color: 'var(--radar-text)' }}
              />
              <button type="submit" className="px-4 py-2 rounded text-sm font-medium" style={button}>Open</button>
            </div>
          </form>
        )}

        {message && (
          <p role="status" className="rounded-xl p-4 text-sm" style={{ ...card, color: message.ok ? GREEN : RED }}>{message.text}</p>
        )}

        {status && (
          <>
            <section className="rounded-xl p-6" style={card}>
              <h2 className="font-semibold mb-3">Setup</h2>
              <ul className="flex flex-col gap-1.5 text-sm">
                {status.settings.map((s) => (
                  <Check key={s.name} ok={s.set && s.complete} text={textOf(s)} />
                ))}
                <Check ok={status.database.ok} text={status.database.ok ? 'Database connected' : status.database.message} />
              </ul>
            </section>

            <section className="rounded-xl p-6" style={card}>
              <h2 className="font-semibold mb-1">Update picks</h2>
              <p className="text-sm mb-4" style={{ color: 'var(--radar-muted)' }}>
                This runs by itself every night and every morning. Running it by hand uses some of your monthly Odds API credits and OddsPapi requests.
              </p>
              <button onClick={run} disabled={running} className="px-5 py-2 rounded text-sm font-medium disabled:opacity-50" style={button}>
                {running ? 'Updating… (this can take a few minutes)' : 'Run update now'}
              </button>
              <p className="text-sm mt-4">
                Picks saved: {status.picksToday} for today, {status.picksTomorrow} for tomorrow.{' '}
                {status.model
                  ? `The model has learned from ${status.model.trained_on.toLocaleString('en-GB')} finished matches.`
                  : 'The model is still on its starting data.'}
              </p>
            </section>

            <section className="rounded-xl p-6" style={card}>
              <h2 className="font-semibold mb-3">Recent updates</h2>
              {status.runs.length === 0 && <p className="text-sm" style={{ color: 'var(--radar-muted)' }}>None yet.</p>}
              <ul className="flex flex-col gap-3 text-sm">
                {status.runs.map((r) => (
                  <li key={r.id}>
                    <p style={{ color: LABELS[labelOf(r)] }}>
                      {labelOf(r)}
                      <span style={{ color: 'var(--radar-muted)' }}>
                        {' '}· {new Date(r.started_at).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' })} UTC ·{' '}
                        {r.trigger === 'schedule' ? 'automatic' : 'by hand'}
                        {r.credits_left !== null && ` · ${r.credits_left} credits left`}
                      </span>
                    </p>
                    {r.message && <p style={{ color: '#a8b3c2' }}>{r.message}</p>}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  )
}

function Check({ ok, text }: { ok: boolean; text: string }) {
  return (
    <li>
      <span style={{ color: ok ? GREEN : RED }}>{ok ? '✓' : '✗'}</span> {text}
    </li>
  )
}
