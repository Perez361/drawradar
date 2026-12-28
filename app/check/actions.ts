'use server'

// What the owner can do on /check. Anyone on the internet can call these functions, so each one
// checks for itself who is asking and whether the values make sense.

import { refresh } from 'next/cache'
import type { Reply } from './ask'
import { isOwner, signIn, signOut } from '@/lib/auth'
import { addDays, isDate, longDate, utcDate } from '@/lib/dates'
import { removeMyMatch, saveMyMatches, saveMyScore } from '@/lib/my-matches'
import { getMatches } from '@/lib/queries'
import { findMatch } from '@/lib/team-names'
import type { TypedMatch } from '@/lib/typed-matches'

const MAX_MATCHES = 200
const MAX_NAME = 120

/**
 * Gives the matches we have for today or tomorrow our own odds. Those are for home, draw and away, and a
 * booking has at most the draw odds. The other lines come back as they are.
 */
export async function preferOurOdds(lines: string[]): Promise<string[]> {
  if (lines.length > MAX_MATCHES) return lines
  const days = [utcDate(), addDays(utcDate(), 1)]
  const ours = await getMatches(days)
  return lines.map((line) => {
    const name = line.replace(/ \d+\.\d{2}$/, '').slice(0, MAX_NAME)
    const match = days.map((match_date) => findMatch({ name, match_date }, ours)).find(Boolean)
    if (!match) return line
    return [name, ...[match.home_odds, match.draw_odds, match.away_odds].map((odds) => odds.toFixed(2))].join(' ')
  })
}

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

export async function saveMatches(date: string, matches: Array<Pick<TypedMatch, 'name' | 'odds'>>): Promise<Reply> {
  return asOwner(async () => {
    if (!isDate(date)) return refused('Choose the day of the matches first.')
    if (matches.length > MAX_MATCHES) return refused(`That is too many at once. Save at most ${MAX_MATCHES} matches.`)
    const saved = await saveMyMatches(date, matches.map(({ name, odds }) => ({ name: name.slice(0, MAX_NAME), odds })))
    if (!saved) return done('These matches already have a score, so nothing was changed.')
    return done(`Saved ${saved} ${saved === 1 ? 'match' : 'matches'} for ${longDate(date)}.`)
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
