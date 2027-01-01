// Talks to our own Chrome add-on, in the folder addon/. It works with booking codes in the visitor's browser.

import type { BrowserBookmaker } from '@/lib/convert'

/** Chrome works this out from the key in addon/manifest.json. */
const ADDON = 'obgkflaidmoooahnmpbjmhiedheenbbi'

interface Runtime {
  /** Only there when an add-on wants to hear from this page. */
  sendMessage?: (addon: string, message: unknown, answer: (reply: unknown) => void) => void
  lastError?: unknown
}

/** Null when the add-on is not installed or does not answer. */
function tell<T>(message: unknown): Promise<T | null> {
  const runtime = (window as { chrome?: { runtime?: Runtime } }).chrome?.runtime
  return new Promise((resolve) => {
    if (!runtime?.sendMessage) return resolve(null)
    runtime.sendMessage(ADDON, message, (reply) => resolve(runtime.lastError ? null : (reply as T)))
  })
}

export const hasAddon = async () => (await tell('hello')) === 'hello'

/** The slip as SportyBet writes it down, for readSlip in lib/booking.ts. */
export const openWithAddon = async (code: string, country: string) =>
  (await tell<{ slip: string }>({ code, country }))?.slip ?? null

/** Older versions of the add-on can only read SportyBet codes. */
export const canConvert = async () => Number(await tell('version')) >= 2

export const canMakeBet9ja = async () => Number(await tell('version')) >= 3

export async function askBet9jaWithAddon<T>(url: string, form?: Record<string, string>): Promise<T> {
  const reply = await tell<{ answer: T | null }>({ at: 'bet9ja', url, form })
  if (reply?.answer == null) throw new Error('Bet9ja did not answer the add-on')
  return reply.answer
}

/** What the bookmaker answers to a code, or to selections that need one. Null when it did not answer. */
export const askWithAddon = async (at: BrowserBookmaker, country: string, ask: { code: string } | { selections: unknown[] }) =>
  (await tell<{ answer: unknown }>({ at, country, ...ask }))?.answer ?? null
