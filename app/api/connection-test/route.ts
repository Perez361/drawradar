// Temporary: does KickoffAPI answer Vercel's servers? It sends a made-up key, so the right answer is a refusal.

export const dynamic = 'force-dynamic'

export async function GET() {
  const results = []
  for (const key of ['made-up-key', 'made-up-key…']) {
    const start = Date.now()
    try {
      const res = await fetch('https://api.kickoffapi.com/api/v1/fixtures?date=2026-12-20&format=nested&limit=1', {
        headers: { 'x-api-key': key },
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      })
      const text = await res.text()
      results.push({
        key,
        status: res.status,
        type: res.headers.get('content-type'),
        blocked: res.headers.get('cf-mitigated'),
        ms: Date.now() - start,
        text: text.slice(0, 160),
      })
    } catch (error) {
      results.push({ key, ms: Date.now() - start, error: String(error), cause: String((error as Error).cause ?? '') })
    }
  }
  return Response.json({ node: process.version, region: process.env.VERCEL_REGION, results })
}
