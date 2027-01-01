import { couponUrl, type Bet9jaAnswer } from './bet9ja.ts'
import type { Bet9jaRequest } from './bet9ja-api.ts'

async function readJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    credentials: 'omit',
    headers: { accept: 'application/json, text/plain, */*' },
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(`Bet9ja lookup returned ${res.status}`)
  return res.json()
}

/** Search and booking are form submissions. Only public reads can be retried from the page. */
export function withPageReads(addon: Bet9jaRequest): Bet9jaRequest {
  return async <T>(url: string, form?: Record<string, string>): Promise<T> => {
    if (form) return addon<T>(url, form)
    try {
      return await addon<T>(url)
    } catch {
      return readJson<T>(url)
    }
  }
}

/** Retry a failed server lookup in the current page, without account cookies. */
export async function readCoupon(code: string): Promise<Bet9jaAnswer | null> {
  try {
    const slip = await readJson<Bet9jaAnswer>(couponUrl(code))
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

/** Search, odds and booking straight from the page, without account cookies. */
export const askBet9jaFromPage: Bet9jaRequest = async <T>(url: string, form?: Record<string, string>): Promise<T> => {
  const res = await fetch(url, {
    method: form ? 'POST' : 'GET',
    credentials: 'omit',
    headers: { accept: 'application/json, text/plain, */*' },
    body: form ? new URLSearchParams(form) : undefined,
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(`Bet9ja answered ${res.status}`)
  return res.json()
}