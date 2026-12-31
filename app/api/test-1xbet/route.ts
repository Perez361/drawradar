// Temporary: shows what 1xBet answers to our server, before conversion is built on it. Delete afterwards.

export const dynamic = 'force-dynamic'

const SITES = ['https://1xbet.com.gh', 'https://1xbet.ng', 'https://1xbet.com']

async function ask(url: string, body?: unknown) {
  try {
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    return { status: res.status, body: (await res.text()).slice(0, 4000) }
  } catch (error) {
    return { status: null, body: String(error) }
  }
}

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code') ?? ''
  if (!/^[A-Za-z0-9]{4,10}$/.test(code)) return Response.json({ problem: 'Add ?code= and a 1xBet code.' }, { status: 400 })
  const answers = await Promise.all(
    SITES.map(async (site) => ({
      site,
      coupon: await ask(`${site}/MobileLiveBet/Mobile_LoadCoupon`, { Guid: code, Lng: 'en' }),
      search: await ask(`${site}/LineFeed/Web_SearchZip?text=Arsenal&limit=2&lng=en`),
    })),
  )
  return Response.json(answers)
}
