import { couponUrl, type Bet9jaAnswer } from './bet9ja.ts'

/** Retry a failed server lookup in the current page, without account cookies. */
export async function readCoupon(code: string): Promise<Bet9jaAnswer | null> {
  try {
    const res = await fetch(couponUrl(code), {
      credentials: 'omit',
      headers: { accept: 'application/json, text/plain, */*' },
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) return null
    const slip: Bet9jaAnswer = await res.json()
    if (typeof slip?.R !== 'string') return null
    // Send only the selections needed for match identification.
    const O = Object.fromEntries(Object.entries(slip.D?.O ?? {}).map(([key, game]) => {
      const { E_ID, E_NAME, V, STARTDATEUTC, SPORT_ID, M_NAME, SGN } = game
      return [key, { E_ID, E_NAME, V, STARTDATEUTC, SPORT_ID, M_NAME, SGN }]
    }))
    return { R: slip.R, D: { O } }
  } catch {
    return null
  }
}
