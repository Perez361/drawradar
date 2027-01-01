// Reads and makes Bet9ja booking codes. It runs close to Africa, see vercel.json.

import { areLegs, MAX_GAMES, readAnyCode } from '@/lib/convert'
import { loadBet9ja, makeBet9ja } from '@/lib/bet9ja-api'

export const dynamic = 'force-dynamic'
/** Up to 50 games are looked up one by one. */
export const maxDuration = 60

const problem = (text: string, status: number) => Response.json({ problem: text }, { status })
const failed = (error: unknown) => {
  console.error('[bet9ja]', error)
  return problem('The games could not be looked up. Please try again in a few minutes.', 502)
}

export async function GET(request: Request) {
  const code = readAnyCode(new URL(request.url).searchParams.get('code') ?? '')
  if (!code) return problem('This is not a booking code.', 400)
  try {
    const found = await loadBet9ja(code)
    return found ? Response.json(found) : problem('Bet9ja does not know this code. It may be wrong or expired.', 404)
  } catch (error) {
    return failed(error)
  }
}

export async function POST(request: Request) {
  const legs = ((await request.json().catch(() => null)) as { legs?: unknown } | null)?.legs
  if (!areLegs(legs)) return problem(`A code can have at most ${MAX_GAMES} games.`, 400)
  try {
    return Response.json(await makeBet9ja(legs))
  } catch (error) {
    return failed(error)
  }
}
