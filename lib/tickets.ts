// Builds the day's tickets: total odds of about 2, 3, 4 and 5, from teams to win. No draws.
//
// Tested on 42,000 matches from 2020 to 2026, on 716 days. The tickets won 48%, 33%, 19% and 20% of the time,
// and on 76% of the days at least one of the four won. Adding over and under 2.5 goals did not help.

export const TARGETS = [2, 3, 4, 5] as const

/** One game has no spread, and with every extra game the bookmaker's margin is paid once more. */
const GAMES_PER_TICKET = [2, 3]
/** How far the total odds can be from the target. */
const LOWEST = 0.97
const HIGHEST = 1.12
/** Below this, a game adds a risk but hardly any odds. */
const MIN_ODDS = 1.15
/** Only the best games are combined, or there would be far too many combinations. */
const GAMES_TO_COMBINE = 14

/**
 * Teams with low odds win a bit more often than the bookmakers' fair chance says, and the others a bit less.
 * Learned from 57,000 matches: 1.25 to 1.50 won 72% of the time, where the fair chance was 68%.
 */
const WIN_INTERCEPT = 0.0561
const WIN_SLOPE = 1.1248

export interface TicketMatch {
  id: string
  kickoff: string
  homeOdds: number
  awayOdds: number
  fairHome: number
  fairAway: number
}

export interface TicketGame {
  id: string
  kickoff: string
  side: 'home' | 'away'
  odds: number
  chance: number
}

export interface Ticket {
  target: number
  games: TicketGame[]
}

/** Chance that a team wins, from the bookmakers' fair chance. */
export function winChance(fair: number): number {
  const p = Math.min(0.98, Math.max(0.02, fair))
  return 1 / (1 + Math.exp(-(WIN_INTERCEPT + WIN_SLOPE * Math.log(p / (1 - p)))))
}

const product = (numbers: number[]) => numbers.reduce((total, n) => total * n, 1)
export const totalOdds = (games: Array<{ odds: number }>) => product(games.map((g) => g.odds))
export const totalChance = (games: Array<{ chance: number }>) => product(games.map((g) => g.chance))

/** What a game is worth: its chance compared with what its odds ask for. */
const value = (g: TicketGame) => g.chance * g.odds

/** Every way to take `size` games out of the list. */
function* combinations(games: TicketGame[], size: number, start = 0): Generator<TicketGame[]> {
  if (size === 0) yield []
  else for (let i = start; i < games.length; i++) for (const rest of combinations(games, size - 1, i + 1)) yield [games[i], ...rest]
}

/** The tickets for these targets. No match is in two of them, so one bad result can only spoil one ticket. */
export function buildTickets(matches: TicketMatch[], targets: readonly number[] = TARGETS): Ticket[] {
  const all = matches.map((m): TicketGame => {
    const home: TicketGame = { id: m.id, kickoff: m.kickoff, side: 'home', odds: m.homeOdds, chance: winChance(m.fairHome) }
    const away: TicketGame = { id: m.id, kickoff: m.kickoff, side: 'away', odds: m.awayOdds, chance: winChance(m.fairAway) }
    return home.chance >= away.chance ? home : away
  })
  const used = new Set<string>()
  const tickets: Ticket[] = []
  for (const target of targets) {
    let best: TicketGame[] | null = null
    let bestValue = 0
    for (const size of GAMES_PER_TICKET) {
      const usual = target ** (1 / size)
      const games = all
        .filter((g) => !used.has(g.id) && g.odds >= MIN_ODDS && g.odds >= usual * 0.8 && g.odds <= usual * 1.25)
        .sort((a, b) => value(b) - value(a) || a.id.localeCompare(b.id))
        .slice(0, GAMES_TO_COMBINE)
      for (const combination of combinations(games, size)) {
        const odds = totalOdds(combination)
        if (odds < target * LOWEST || odds > target * HIGHEST) continue
        const worth = product(combination.map(value))
        if (worth > bestValue) [best, bestValue] = [combination, worth]
      }
    }
    if (!best) continue
    for (const g of best) used.add(g.id)
    tickets.push({ target, games: [...best].sort((a, b) => a.kickoff.localeCompare(b.kickoff) || a.id.localeCompare(b.id)) })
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
