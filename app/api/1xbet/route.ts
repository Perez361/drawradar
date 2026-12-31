// Reads a 1xBet booking code. It has to run outside the US, see vercel.json. It sends no account or cookies.

import { pawaMatches } from '@/lib/betpawa'
import { readAnyCode } from '@/lib/convert'
import { readXbet, type XbetAnswer } from '@/lib/xbet'

export const dynamic = 'force-dynamic'

const problem = (text: string, status: number) => Response.json({ problem: text }, { status })

export async function GET(request: Request) {
  const code = readAnyCode(new URL(request.url).searchParams.get('code') ?? '')
  if (!code) return problem('This is not a booking code.', 400)

  let answer: XbetAnswer
  try {
    const res = await fetch('https://1xbet.com.gh/service-api/LiveBet/Open/GetCoupon', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ Guid: code, Lng: 'en', partner: 1 }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error(`1xBet answered with error ${res.status}.`)
    answer = (await res.json()) as XbetAnswer
  } catch (error) {
    console.error('[1xbet]', error)
    return problem('1xBet did not answer. Please try again in a few minutes.', 502)
  }

  try {
    const found = readXbet(answer, await pawaMatches())
    return found ? Response.json(found) : problem('1xBet does not know this code. It may be wrong or expired.', 404)
  } catch (error) {
    console.error('[1xbet]', error)
    return problem('The games could not be matched. Please try again in a few minutes.', 502)
  }
}
