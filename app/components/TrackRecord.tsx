import type { TierRecord } from '@/lib/db'
import { TIERS } from '@/lib/picks'

export const TIER_NAMES: Record<number, string> = { 3: 'Best 3', 5: 'Best 5', 10: 'Top 10' }

export function hitRate(r: { settled: number; draws: number } | undefined): string {
  return r?.settled ? `${Math.round((100 * r.draws) / r.settled)}%` : '–'
}

/** One tile per tier with its real hit rate so far. */
export default function TrackRecord({ record }: { record: TierRecord[] }) {
  return (
    <div className="grid grid-cols-3 gap-3 sm:gap-4">
      {TIERS.map((tier) => {
        const r = record.find((x) => x.tier === tier)
        return (
          <div
            key={tier}
            className="rounded-xl p-3 sm:p-5 text-center"
            style={{ background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }}
          >
            <p className="text-xs font-semibold" style={{ color: 'var(--radar-muted)' }}>{TIER_NAMES[tier]}</p>
            <p className="text-2xl font-bold my-1 tabular-nums" style={{ color: 'var(--radar-green)' }}>{hitRate(r)}</p>
            <p className="text-xs" style={{ color: 'var(--radar-muted)' }}>
              {r ? `${r.draws} of ${r.settled} were draws` : 'No results yet'}
            </p>
          </div>
        )
      })}
    </div>
  )
}
