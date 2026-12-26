// All dates are UTC, so the server, the database and the page always agree on what "today" is.

export const HOUR_MS = 3_600_000
export const DAY_MS = 24 * HOUR_MS

/** 2026-12-26 */
export function utcDate(at: Date = new Date()): string {
  return at.toISOString().slice(0, 10)
}

export function addDays(date: string, days: number): string {
  return utcDate(new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS))
}

/** True for a real date written as 2026-12-26. */
export function isDate(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text))
}

export function startOf(date: string): Date {
  return new Date(`${date}T00:00:00Z`)
}

/** Days left in the month, today included. */
export function daysLeftInMonth(at: Date): number {
  const lastDay = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate()
  return lastDay - at.getUTCDate() + 1
}

/** Saturday 26 December */
export function longDate(date: string): string {
  return startOf(date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
}

/** 15:00 */
export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })
}
