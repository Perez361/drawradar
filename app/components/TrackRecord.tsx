import type { TierRecord } from '@/lib/db'
import { TIERS } from '@/lib/picks'
import type { HitRate } from '@/lib/queries'

export const TIER_NAMES: Record<number, string> = { 3: 'Best 3', 5: 'Best 5', 10: 'Top 10' }

export function hitRate(r: HitRate | undefined): string {
  return r?.settled ? `${Math.round((100 * r.draws) / r.settled)}%` : '–'
}

/** A hit rate so far, with the numbers behind it. */
export function RecordTile({ title, record }: { title: string; record: HitRate | undefined }) {
  return (
    <div
      className="rounded-xl p-3 sm:p-5 text-center"
      style={{ background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }}
    >
      <p className="text-xs font-semibold" style={{ color: 'var(--radar-muted)' }}>{title}</p>
      <p className="text-2xl font-bold my-1 tabular-nums" style={{ color: 'var(--radar-green)' }}>{hitRate(record)}</p>
      <p className="text-xs" style={{ color: 'var(--radar-muted)' }}>
        {record?.settled ? `${record.draws} of ${record.settled} were draws` : 'No results yet'}
      </p>
    </div>
  )
}

/** One tile per tier. */
export default function TrackRecord({ record }: { record: TierRecord[] }) {
  return (
    <div className="grid grid-cols-3 gap-3 sm:gap-4">
      {TIERS.map((tier) => (
        <RecordTile key={tier} title={TIER_NAMES[tier]} record={record.find((r) => r.tier === tier)} />
      ))}
    </div>
  )
}
