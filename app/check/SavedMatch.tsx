'use client'

import { useState, useTransition } from 'react'
import { removeMatch, saveScore } from './actions'
import { ask, type Reply } from './ask'
import type { MyMatchRow } from '@/lib/db'

const field = { background: 'var(--radar-bg)', border: '1px solid var(--radar-border)', color: 'var(--radar-text)' }
const button = { background: 'rgba(0,255,135,0.1)', color: '#00ff87', border: '1px solid rgba(0,255,135,0.3)' }

/** One saved match with its score, or two boxes to type it in. */
export default function SavedMatch({ match, played }: { match: MyMatchRow; played: boolean }) {
  const [editing, setEditing] = useState(false)
  const [problem, setProblem] = useState('')
  const [busy, startWork] = useTransition()
  const hasScore = match.is_draw !== null

  const run = (action: () => Promise<Reply>) =>
    startWork(async () => {
      const reply = await ask(action)
      setProblem(reply.message)
      if (reply.ok) setEditing(false)
    })

  return (
    <li className="px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" style={{ borderTop: '1px solid var(--radar-border)' }}>
      <div className="flex-1 min-w-[13rem]">
        <p className="font-semibold break-words">{match.name}</p>
        <div className="flex flex-wrap gap-x-2" style={{ color: 'var(--radar-muted)' }}>
          <span>{Math.round(match.draw_chance * 100)}% · odds {match.draw_odds.toFixed(2)}</span>
          {hasScore && !editing && <SmallButton onClick={() => setEditing(true)}>Change</SmallButton>}
          <SmallButton
            disabled={busy}
            onClick={() => { if (confirm(`Remove ${match.name}?`)) run(() => removeMatch(match.id)) }}
          >
            Remove
          </SmallButton>
        </div>
        {problem && <p role="alert" style={{ color: '#f87171' }}>{problem}</p>}
      </div>

      {hasScore && !editing && (
        <p className="font-semibold tabular-nums" style={{ color: match.is_draw ? '#00ff87' : '#f87171' }}>
          {match.is_draw ? '✓' : '✗'} {match.home_goals}–{match.away_goals}
        </p>
      )}
      {!hasScore && !played && <p style={{ color: 'var(--radar-muted)' }}>Not played yet</p>}
      {(editing || (!hasScore && played)) && (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            run(() => saveScore(match.id, String(form.get('home')), String(form.get('away'))))
          }}
        >
          <Goals side="home" match={match} />
          –
          <Goals side="away" match={match} />
          <button type="submit" disabled={busy} className="px-3 py-1.5 rounded font-medium disabled:opacity-50" style={button}>
            Save score
          </button>
        </form>
      )}
    </li>
  )
}

function Goals({ side, match }: { side: 'home' | 'away'; match: MyMatchRow }) {
  return (
    <input
      name={side}
      aria-label={`Goals of the ${side} team, ${match.name}`}
      inputMode="numeric"
      maxLength={2}
      autoComplete="off"
      defaultValue={match[`${side}_goals`] ?? ''}
      className="w-11 rounded px-2 py-1.5 text-base sm:text-sm text-center tabular-nums"
      style={field}
    />
  )
}

function SmallButton(props: { onClick: () => void; disabled?: boolean; children: string }) {
  return <button type="button" className="underline hover:text-white disabled:opacity-50" {...props} />
}
