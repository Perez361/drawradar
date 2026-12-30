'use server'

import { loadPawa, makePawa } from '@/lib/betpawa'
import { MAX_GAMES, readAnyCode, type LeftOut, type Leg } from '@/lib/convert'

const NO_ANSWER = 'betPawa does not answer right now. Please try again in a few minutes.'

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
