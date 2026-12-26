'use client'

import { useActionState } from 'react'
import { signInAsOwner } from './actions'
import { ask } from './ask'

/** Closed until it is needed, because visitors have no use for it. */
export default function SignIn() {
  const [problem, submit, busy] = useActionState(async (_: string, form: FormData) => {
    const reply = await ask(() => signInAsOwner(String(form.get('password'))))
    return reply.message
  }, '')

  return (
    <details className="rounded-xl p-4 sm:p-6 mb-6" style={{ background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }}>
      <summary className="font-semibold cursor-pointer">Site owner: save your matches</summary>
      <form action={submit}>
        <label htmlFor="password" className="block text-sm mt-3 mb-3" style={{ color: 'var(--radar-muted)' }}>
          Sign in with your admin password, the CRON_SECRET value from your Vercel settings. You stay signed in on this device.
        </label>
        <div className="flex gap-2">
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="flex-1 min-w-0 rounded px-3 py-2 text-base sm:text-sm"
            style={{ background: 'var(--radar-bg)', border: '1px solid var(--radar-border)', color: 'var(--radar-text)' }}
          />
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded text-sm font-medium disabled:opacity-50"
            style={{ background: 'rgba(0,255,135,0.1)', color: '#00ff87', border: '1px solid rgba(0,255,135,0.3)' }}
          >
            Sign in
          </button>
        </div>
        {problem && <p role="alert" className="text-sm mt-3" style={{ color: '#f87171' }}>{problem}</p>}
      </form>
    </details>
  )
}
