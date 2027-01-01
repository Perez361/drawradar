// Builds the day's tickets: total odds of about 2, 3, 4 and 5, as a mix of wins, double chance, goals, team
// goals, both teams to score and handicaps. No bets on a draw.

import { betChance, betInfo, type Bet, type BetPrice } from './bets.ts'

export const TARGETS = [2, 3, 4, 5] as const

/** A mixed ticket has this many games, each with another kind of bet. */
const MIXED_GAMES = [3, 4]
/** If only the odds for wins are known, fewer games are better: every game pays the bookmaker's margin. */
const PLAIN_GAMES = [2, 3]
/** How far the total odds can be from the target. */
const LOWEST = 0.97
const HIGHEST = 1.12
/** Below this, a game adds a risk but hardly any odds. */
const MIN_ODDS = 1.15
/** Only the best bets are combined, or there would be far too many combinations. */
const BETS_PER_KIND = 6
/** Odds that look better than this are usually old or wrong. */
const TOO_GOOD = 1.06

export interface TicketMatch {
  id: string
  kickoff: string
  bets: BetPrice[]
  onSportyBet?: boolean
}

export interface TicketGame {
  id: string
  kickoff: string
  bet: Bet
  odds: number
  chance: number
}

export interface Ticket {
  target: number
  games: TicketGame[]
}

const product = (numbers: number[]) => numbers.reduce((total, n) => total * n, 1)
export const totalOdds = (games: Array<{ odds: number }>) => product(games.map((g) => g.odds))
export const totalChance = (games: Array<{ chance: number }>) => product(games.map((g) => g.chance))

/** What a bet is worth: its chance compared with what its odds ask for. */
const value = (g: TicketGame) => g.chance * g.odds
const kindOf = (g: TicketGame) => betInfo(g.bet).kind

/** The most valuable combination of `size` games that comes close to the target. */
function bestCombination(games: TicketGame[], size: number, target: number, isMixed: boolean) {
  let best: { games: TicketGame[]; worth: number } | null = null
  const add = (chosen: TicketGame[], start: number, odds: number, worth: number) => {
    if (odds > target * HIGHEST) return
    if (chosen.length === size) {
      if (odds >= target * LOWEST && (!best || worth > best.worth)) best = { games: chosen, worth }
      return
    }
    for (let i = start; i < games.length; i++) {
      const next = games[i]
      if (chosen.some((g) => g.id === next.id || (isMixed && kindOf(g) === kindOf(next)))) continue
      add([...chosen, next], i + 1, odds * next.odds, worth * value(next))
    }
  }
  add([], 0, 1, 1)
  return best as { games: TicketGame[]; worth: number } | null
}

/** The tickets for these targets. No match is in two of them, so one bad result can only spoil one ticket. */
export function buildTickets(matches: TicketMatch[], targets: readonly number[] = TARGETS): Ticket[] {
  const all = matches
    .flatMap(({ id, kickoff, bets }) =>
      bets.map(({ bet, odds, fair }): TicketGame => ({ id, kickoff, bet, odds, chance: betChance(bet, fair) })),
    )
        .filter((g) => g.bet !== 'under_3.5' && g.bet !== 'both_score' && g.odds >= MIN_ODDS && value(g) <= TOO_GOOD)
    .sort((a, b) => value(b) - value(a) || a.id.localeCompare(b.id) || a.bet.localeCompare(b.bet))
  const used = new Set<string>()
  const atSportyBet = new Set(matches.filter((m) => m.onSportyBet).map((m) => m.id))
  const preferred = all.filter((g) => atSportyBet.has(g.id))

  const find = (from: TicketGame[], target: number, sizes: number[], isMixed: boolean) => {
    const found = sizes.flatMap((size) => {
      const usual = target ** (1 / size)
      const fitting = from.filter((g) => !used.has(g.id) && g.odds >= usual * 0.8 && g.odds <= usual * 1.25)
      const perKind = new Map<string, number>()
      const few = fitting.filter((g) => {
        const kind = isMixed ? kindOf(g) : ''
        perKind.set(kind, (perKind.get(kind) ?? 0) + 1)
        return perKind.get(kind)! <= (isMixed ? BETS_PER_KIND : 2 * BETS_PER_KIND)
      })
      return bestCombination(few, size, target, isMixed) ?? []
    })
    return found.sort((a, b) => b.worth - a.worth)[0]?.games
  }

  const tickets: Ticket[] = []
  for (const target of targets) {
    // A mixed ticket first, then one with only teams to win. Each time SportyBet's matches are tried first.
    const games =
      find(preferred, target, MIXED_GAMES, true) ??
      find(all, target, MIXED_GAMES, true) ??
      find(preferred, target, PLAIN_GAMES, false) ??
      find(all, target, PLAIN_GAMES, false)
    if (!games) continue
    for (const g of games) used.add(g.id)
    tickets.push({ target, games: [...games].sort((a, b) => a.kickoff.localeCompare(b.kickoff) || a.id.localeCompare(b.id)) })
  }
  return tickets
}

export type Outcome = 'won' | 'lost' | 'void'

/** One lost game loses the ticket. A game that was not played does not count, as at a bookmaker. */
export function ticketOutcome(games: Array<{ outcome: Outcome | null }>): Outcome | null {
  if (games.some((g) => g.outcome === 'lost')) return 'lost'
  if (games.some((g) => g.outcome === null)) return null
  return games.some((g) => g.outcome === 'won') ? 'won' : 'void'
}
