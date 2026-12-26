// Chooses the day's picks. The top 10 is ranked, so Best 5 is ranks 1-5 and Best 3 is ranks 1-3.

export const TIERS = [3, 5, 10] as const
export const MAX_PICKS = 10

/**
 * An average match ends in a draw 26% of the time. Anything below that is not worth picking,
 * so a quiet day can have fewer than 10 picks. In tests, forcing 10 picks on quiet days cut
 * the hit rate from 30.5% to 28.4%.
 */
export const MIN_DRAW_CHANCE = 0.26

export interface Candidate {
  id: string
  kickoff: string
  drawChance: number
  /** True when its result will cost a request. */
  isCostly?: boolean
}

export interface CurrentPick {
  id: string
  kickoff: string
  rank: number
  isCostly?: boolean
}

export interface Choice {
  picks: Array<{ id: string; rank: number }>
  /** Earlier picks that were beaten by better ones before their match started. */
  dropped: string[]
}

/**
 * Picks the matches most likely to end in a draw.
 *
 * Once a picked match kicks off, that pick and its rank are locked. This keeps the track
 * record honest, because a pick can never be swapped after its match has started.
 *
 * At most `maxCostly` of them are costly, so that every pick can get its result.
 */
export function choosePicks(
  candidates: Candidate[],
  current: CurrentPick[],
  now: Date,
  maxCostly = MAX_PICKS,
): Choice {
  const started = (kickoff: string) => new Date(kickoff).getTime() <= now.getTime()

  const locked = current.filter((p) => started(p.kickoff))
  const lockedIds = new Set(locked.map((p) => p.id))
  const takenRanks = new Set(locked.map((p) => p.rank))

  const openRanks = Array.from({ length: MAX_PICKS }, (_, i) => i + 1).filter((r) => !takenRanks.has(r))
  const likeliest = candidates
    .filter((c) => !started(c.kickoff) && !lockedIds.has(c.id) && c.drawChance >= MIN_DRAW_CHANCE)
    .sort((a, b) => b.drawChance - a.drawChance || a.id.localeCompare(b.id))
  const costlyLeft = Math.max(0, maxCostly - locked.filter((p) => p.isCostly).length)
  const tooCostly = new Set(likeliest.filter((c) => c.isCostly).slice(costlyLeft))
  const best = likeliest.filter((c) => !tooCostly.has(c)).slice(0, openRanks.length)

  const picks = best.map((c, i) => ({ id: c.id, rank: openRanks[i] }))
  const kept = new Set([...lockedIds, ...picks.map((p) => p.id)])
  return { picks, dropped: current.filter((p) => !kept.has(p.id)).map((p) => p.id) }
}
