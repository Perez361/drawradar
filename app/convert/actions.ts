'use server'

import { readBet9ja, type Bet9jaAnswer } from '@/lib/bet9ja'
import { loadPawa, makePawa, pawaMatches } from '@/lib/betpawa'
import { MAX_GAMES, readAnyCode, type LeftOut, type Leg } from '@/lib/convert'

const NO_ANSWER = 'betPawa does not answer right now. Please try again in a few minutes.'

/** Browser lookups still need the same fixture mapping as a server lookup. */
export async function matchBet9ja(slip: Bet9jaAnswer) {
  if (!slip || typeof slip.R !== 'string') return { problem: 'Bet9ja did not return a readable slip.' }
  if (slip.R !== 'OK' || !slip.D?.O) return { problem: 'Bet9ja does not know this code. It may be wrong or expired.' }
  const games = Object.entries(slip.D.O)
  if (games.length > MAX_GAMES) return { problem: `A code can have at most ${MAX_GAMES} games.` }
  if (!games.length || games.some(([key, game]) =>
    key.length > 150 || typeof game?.E_NAME !== 'string' || game.E_NAME.length > 190 ||
    typeof game.STARTDATEUTC !== 'string' || !Number.isFinite(Date.parse(game.STARTDATEUTC))
  )) return { problem: 'Bet9ja did not return a readable slip.' }
  try {
    return readBet9ja(slip, await pawaMatches()) ?? { problem: 'Bet9ja returned an empty slip.' }
  } catch (error) {
    console.error('[convert]', error)
    return { problem: NO_ANSWER }
  }
}

export async function loadFromPawa(typed: string): Promise<{ legs: Leg[]; leftOut: LeftOut[] } | { problem: string }> {
  const code = readAnyCode(String(typed))
  try {
    const found = code && (await loadPawa(code))
    return found || { problem: 'betPawa does not know this code. It may be wrong or expired.' }
  } catch (error) {
    console.error('[convert]', error)
    return { problem: NO_ANSWER }
  }
}

export async function makeAtPawa(legs: Leg[]): Promise<{ code: string | null; legs: Leg[]; leftOut: LeftOut[] } | { problem: string }> {
  // This comes from the visitor's browser, so it can be anything.
  const isLeg = (l: Leg) => l && [l.match, l.market, l.line, l.outcome].every((part) => typeof part === 'string' && part.length < 60)
  if (!Array.isArray(legs) || legs.length > MAX_GAMES || !legs.every(isLeg)) return { problem: `A code can have at most ${MAX_GAMES} games.` }
  try {
    return await makePawa(legs)
  } catch (error) {
    console.error('[convert]', error)
    return { problem: NO_ANSWER }
  }
}
