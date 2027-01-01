// Reads and makes 1xBet booking codes. It has to run outside the US, see vercel.json.

import { areLegs, MAX_GAMES, readAnyCode } from '@/lib/convert'
import { loadXbet, makeXbet, probeXbet } from '@/lib/xbet-api'

export const dynamic = 'force-dynamic'
/** Up to 50 games are looked up one by one. */
export const maxDuration = 60

const problem = (text: string, status: number) => Response.json({ problem: text }, { status })
const failed = (error: unknown) => {
  console.error('[1xbet]', error)
  return problem('The games could not be looked up. Please try again in a few minutes.', 502)
}

export async function GET(request: Request) {
  // Temporary, see probeXbet.
  if (new URL(request.url).searchParams.has('probe')) return Response.json(await probeXbet())

  const code = readAnyCode(new URL(request.url).searchParams.get('code') ?? '')
  if (!code) return problem('This is not a booking code.', 400)
  try {
    const found = await loadXbet(code)
    return found ? Response.json(found) : problem('1xBet does not know this code. It may be wrong or expired.', 404)
  } catch (error) {
    return failed(error)
  }
}

export async function POST(request: Request) {
  const legs = ((await request.json().catch(() => null)) as { legs?: unknown } | null)?.legs
  if (!areLegs(legs)) return problem(`A code can have at most ${MAX_GAMES} games.`, 400)
  try {
    return Response.json(await makeXbet(legs))
  } catch (error) {
    return failed(error)
  }
}
