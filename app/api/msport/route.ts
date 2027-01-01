// Reads and makes MSport booking codes. It runs where the SportyBet route runs, see vercel.json. It sends no
// account, cookies or device number, and only asks MSport's address for booking codes. When it gets no answer,
// the page asks through the visitor's own browser.

import { MAX_GAMES, MSPORT_COUNTRIES, readAnyCode } from '@/lib/convert'

export const dynamic = 'force-dynamic'

/** What MSport's website says about itself with every request. */
const HEADERS = {
  accept: 'application/json',
  'accept-language': 'en-US,en;q=0.9',
  apilevel: '2',
  clientid: 'WEB',
  'content-type': 'application/json',
  operid: '3',
  platform: 'WEB',
}

async function ask(country: string, code?: string, selections?: unknown[]) {
  const url = `https://www.msport.com/api/${country}/orders/real-sports/order/share${code ? `/${code}` : ''}`
  try {
    const res = await fetch(url, {
      method: selections ? 'POST' : 'GET',
      headers: HEADERS,
      body: selections ? JSON.stringify({ selections }) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    const text = await res.text()
    // The start of the answer says why.
    if (!res.ok) throw new Error(`MSport answered with error ${res.status}: ${text.slice(0, 300)}`)
    return Response.json(JSON.parse(text))
  } catch (error) {
    console.error('[msport]', error)
    return Response.json({ problem: 'MSport did not answer.' }, { status: 502 })
  }
}

const refuse = () => Response.json({ problem: 'This request is not complete.' }, { status: 400 })

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const country = params.get('c') ?? ''
  const code = readAnyCode(params.get('code') ?? '')
  return MSPORT_COUNTRIES.includes(country) && code ? ask(country, code) : refuse()
}

export async function POST(request: Request) {
  const { c, selections } = ((await request.json().catch(() => null)) ?? {}) as { c?: unknown; selections?: unknown }
  const isComplete = typeof c === 'string' && MSPORT_COUNTRIES.includes(c) && Array.isArray(selections) && selections.length > 0 && selections.length <= MAX_GAMES
  return isComplete ? ask(c, undefined, selections) : refuse()
}
