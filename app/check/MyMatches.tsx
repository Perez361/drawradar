import { signOutAsOwner } from './actions'
import SavedMatch from './SavedMatch'
import { RecordTile } from '../components/TrackRecord'
import { longDate, utcDate } from '@/lib/dates'
import type { MyMatchRow } from '@/lib/db'
import { MIN_DRAW_CHANCE } from '@/lib/picks'
import { getMyMatches, getMyRecord } from '@/lib/queries'

/** Older days stay closed, so the page does not keep getting longer. */
const DAYS_OPEN = 7

/** The owner's saved matches. Only render this for the owner. */
export default async function MyMatches() {
  let data: { matches: MyMatchRow[]; record: Awaited<ReturnType<typeof getMyRecord>> } | null = null
  let problem = ''
  try {
    const [matches, record] = await Promise.all([getMyMatches(), getMyRecord()])
    data = { matches, record }
  } catch (error) {
    console.error('[check]', error)
    problem = error instanceof Error ? error.message : String(error)
  }

  const days = new Map<string, MyMatchRow[]>()
  for (const m of data?.matches ?? []) days.set(m.match_date, [...(days.get(m.match_date) ?? []), m])
  const list = [...days]

  return (
    <section className="mb-8">
      <div className="flex items-baseline justify-between gap-4 mb-3">
        <h2 className="text-xl font-bold tracking-tight">Saved matches</h2>
        <form action={signOutAsOwner}>
          <button type="submit" className="text-sm underline" style={{ color: 'var(--radar-muted)' }}>Sign out</button>
        </form>
      </div>

      {problem && <p role="alert" className="text-sm" style={{ color: '#f87171' }}>{problem}</p>}
      {data && list.length === 0 && (
        <p className="text-sm" style={{ color: 'var(--radar-muted)' }}>None yet. Type some matches above and save them.</p>
      )}
      {data && list.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-4">
            <RecordTile title="All saved matches" record={data.record.all} />
            <RecordTile title={`Rated ${100 * MIN_DRAW_CHANCE}% or higher`} record={data.record.strong} />
          </div>
          <p className="text-sm mb-4" style={{ color: '#a8b3c2' }}>
            Every night we fill in the scores from the leagues we follow. Please type in the others.
          </p>
          {list.slice(0, DAYS_OPEN).map(([date, matches]) => <Day key={date} date={date} matches={matches} />)}
          {list.length > DAYS_OPEN && (
            <details>
              <summary className="text-sm cursor-pointer mb-4" style={{ color: '#00ff87' }}>Older days</summary>
              {list.slice(DAYS_OPEN).map(([date, matches]) => <Day key={date} date={date} matches={matches} />)}
            </details>
          )}
        </>
      )}
    </section>
  )
}

function Day({ date, matches }: { date: string; matches: MyMatchRow[] }) {
  const played = date <= utcDate()
  const done = matches.filter((m) => m.is_draw !== null)
  return (
    <section className="rounded-xl mb-4 overflow-hidden" style={{ background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }}>
      <div className="px-4 py-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="font-semibold">{longDate(date)}</h3>
        <p className="text-xs" style={{ color: 'var(--radar-muted)' }}>
          {done.length ? `${done.filter((m) => m.is_draw).length} of ${done.length} were draws` : played && 'Waiting for scores'}
        </p>
      </div>
      <ul>{matches.map((m) => <SavedMatch key={m.id} match={m} played={played} />)}</ul>
    </section>
  )
}
