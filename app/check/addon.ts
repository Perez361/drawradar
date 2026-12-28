// Talks to our own Chrome add-on, in the folder addon/. It opens a booking code at SportyBet in the
// visitor's browser, and answers with the slip that SportyBet then makes.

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
