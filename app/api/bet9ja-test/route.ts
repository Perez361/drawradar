export const dynamic = 'force-dynamic'

export async function GET() {
  const res = await fetch(
    'https://sports.bet9ja.com/mobile/feapi/PalimpsestAjax/GetEvent?EVENTID=887404714&ISCODE=0&v_cache_version=1.335.2.253',
    { cache: 'no-store', headers: { accept: 'application/json' } },
  )
  return Response.json({ region: process.env.VERCEL_REGION, status: res.status })
}
