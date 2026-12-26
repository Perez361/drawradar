'use server'

// What the owner can do on /check. Anyone on the internet can call these functions, so each one
// checks for itself who is asking and whether the values make sense.

import { refresh } from 'next/cache'
import type { Reply } from './ask'
import { isOwner, signIn, signOut } from '@/lib/auth'
import { BetCodes, BookingError, COUNTRIES, readCode, type BookedMatch } from '@/lib/bet-codes'
import { isDate, longDate } from '@/lib/dates'
import { removeMyMatch, saveMyMatches, saveMyScore, type MatchToSave } from '@/lib/my-matches'

const MAX_MATCHES = 200
const MAX_NAME = 120

const done = (message = ''): Reply => ({ ok: true, message })
const refused = (message: string): Reply => ({ ok: false, message })

export async function signInAsOwner(password: string): Promise<Reply> {
  const problem = await signIn(password)
  if (problem) return refused(problem)
  refresh()
  return done()
}

export async function signOutAsOwner(): Promise<void> {
  await signOut()
  refresh()
}

async function asOwner(work: () => Promise<Reply>): Promise<Reply> {
  if (!(await isOwner())) return refused('You are signed out. Reload the page and sign in again.')
  try {
    const reply = await work()
    if (reply.ok) refresh()
    return reply
  } catch (error) {
    console.error('[check]', error)
    return refused(error instanceof Error ? error.message : String(error))
  }
}

/** Opens a SportyBet booking code. This saves nothing yet. */
export async function openCode(text: string, country: string): Promise<Reply & { matches?: BookedMatch[] }> {
  const key = process.env.BET_CODES_API_KEY
  if (!(await isOwner())) return refused('You are signed out. Reload the page and sign in again.')
  if (!key) return refused('BET_CODES_API_KEY is not set. Add it in Vercel → Settings → Environment Variables, then redeploy.')
  const booking = readCode(text)
  if (!booking) return refused('Enter a booking code of 5 to 10 letters and numbers, or paste the link SportyBet shares.')
  if (!(country in COUNTRIES)) return refused('Choose a country first.')
  try {
    const matches = await new BetCodes(key).open(booking.code, booking.country ?? country)
    if (!matches.length) return refused('There are no football matches in this booking.')
    return { ...done(), matches }
  } catch (error) {
    if (error instanceof BookingError) return refused(error.message)
    console.error('[check]', error)
    return refused('This booking could not be read. Please try again later.')
  }
}

export async function saveMatches(matches: MatchToSave[]): Promise<Reply> {
  return asOwner(async () => {
    if (!matches.every((m) => isDate(m.date))) return refused('Choose the day of the matches first.')
    if (matches.length > MAX_MATCHES) return refused(`That is too many at once. Save at most ${MAX_MATCHES} matches.`)
    const saved = await saveMyMatches(matches.map((m) => ({ ...m, name: m.name.slice(0, MAX_NAME) })))
    if (!saved) return done('These matches already have a score, so nothing was changed.')
    const days = new Set(matches.map((m) => m.date))
    return done(`Saved ${saved} ${saved === 1 ? 'match' : 'matches'}${days.size === 1 ? ` for ${longDate(matches[0].date)}` : ''}.`)
  })
}

/** Two empty boxes take the score away again. */
export async function saveScore(id: number, home: string, away: string): Promise<Reply> {
  return asOwner(async () => {
    const goals = [home, away].map((text) => text.trim())
    const isEmpty = goals.every((text) => text === '')
    if (!isEmpty && !goals.every((text) => /^\d{1,2}$/.test(text))) {
      return refused('Type the goals of both teams, for example 1 and 1.')
    }
    await saveMyScore(id, isEmpty ? null : { home: Number(goals[0]), away: Number(goals[1]) })
    return done()
  })
}

export async function removeMatch(id: number): Promise<Reply> {
  return asOwner(async () => {
    await removeMyMatch(id)
    return done()
  })
}
