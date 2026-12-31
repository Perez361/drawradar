// Reads 1xBet's booking codes. 1xBet numbers its matches in its own way, so a game is paired with a match of
// betPawa by team names and kick-off time, and takes the Sportradar number from there. This file has no
// network code, so it can be tested on its own.

import type { LeftOut, Leg } from './convert.ts'
import { isSameMatch } from './team-names.ts'

export interface XbetAnswer {
  Success?: boolean
  Value?: {
    Events?: Array<{
      SportId: number
      Type: number
      Coef: number
      Start: number
      Opp1?: string
      Opp2?: string
      Opp1Eng?: string
      Opp2Eng?: string
      MarketName?: string
    }>
  } | null
}

/** A match with its Sportradar number. */
export interface KnownMatch {
  match: string
  home_team: string
  away_team: string
  kickoff: string
}

/** 1xBet's bet types that are understood, as outcomes of Sportradar's result bet. */
const RESULT: Record<number, { outcome: string; name: string }> = {
  1: { outcome: '1', name: '1X2: Home' },
  2: { outcome: '2', name: '1X2: Draw' },
  3: { outcome: '3', name: '1X2: Away' },
}

/** The games of a code, or null if 1xBet does not know it. */
export function readXbet(answer: XbetAnswer, matches: KnownMatch[]): { legs: Leg[]; leftOut: LeftOut[] } | null {
  const events = answer.Success ? answer.Value?.Events : null
  if (!events?.length) return null
  const legs: Leg[] = []
  const leftOut: LeftOut[] = []
  for (const event of events) {
    const home_team = event.Opp1Eng || event.Opp1 || ''
    const away_team = event.Opp2Eng || event.Opp2 || ''
    const kickoff = event.Start * 1000
    const bet = RESULT[event.Type]
    const wanted = { home_team, away_team, kickoff: new Date(kickoff).toISOString() }
    const found = matches.filter((m) => isSameMatch(wanted, m))
    const match = found.length === 1 ? found[0].match : ''
    const leg: Leg = {
      match,
      market: bet ? '1' : '',
      line: '',
      outcome: bet?.outcome ?? '',
      isFootball: event.SportId === 1,
      kickoff,
      teams: `${home_team} vs ${away_team}`,
      bet: bet?.name ?? event.MarketName ?? 'Bet',
      odds: event.Coef || null,
    }
    if (!leg.isFootball) leftOut.push({ leg, reason: 'only football can be converted' })
    else if (!bet) leftOut.push({ leg, reason: 'this kind of bet cannot be converted yet' })
    else if (kickoff <= Date.now()) leftOut.push({ leg, reason: 'already started' })
    else if (!match) leftOut.push({ leg, reason: 'could not be sure which match this is' })
    else legs.push(leg)
  }
  return { legs, leftOut }
}
