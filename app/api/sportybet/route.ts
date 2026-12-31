// Reads and makes SportyBet booking codes. It has to run outside the US, see vercel.json. It sends no
// account or cookies, and only asks SportyBet's address for booking codes.

import { MAX_GAMES, readAnyCode } from '@/lib/convert'

export const dynamic = 'force-dynamic'

const COUNTRY = /^[a-z]{2}$/

async function ask(country: string, code?: string, selections?: unknown[]) {
  const url = `https://www.sportybet.com/api/${country}/orders/share${code ? `/${code}` : ''}`
  try {
    const res = await fetch(url, {
      method: selections ? 'POST' : 'GET',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: selections ? JSON.stringify({ selections }) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error(`SportyBet answered with error ${res.status}.`)
    return Response.json(await res.json())
  } catch (error) {
    console.error('[sportybet]', error)
    return Response.json({ problem: 'SportyBet did not answer.' }, { status: 502 })
  }
}

const refuse = () => Response.json({ problem: 'This request is not complete.' }, { status: 400 })

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const country = params.get('c') ?? ''
  const code = readAnyCode(params.get('code') ?? '')
  return COUNTRY.test(country) && code ? ask(country, code) : refuse()
}

export async function POST(request: Request) {
  const { c, selections } = ((await request.json().catch(() => null)) ?? {}) as { c?: unknown; selections?: unknown }
  const isComplete = typeof c === 'string' && COUNTRY.test(c) && Array.isArray(selections) && selections.length > 0 && selections.length <= MAX_GAMES
  return isComplete ? ask(c, undefined, selections) : refuse()
}
