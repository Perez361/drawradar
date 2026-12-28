// SportyBet bookings: the code, a picture of the games, and the slip that our Chrome add-on brings.
//
// A code does not say which games are in it. Only SportyBet knows, so a code is always opened there,
// in the visitor's own app or browser. DrawRadar gets the games from what SportyBet then shows.
//
// This file has no database or network code, so it can be tested on its own.

// ─── Codes and links ──────────────────────────────────────────────────────────

/** Finds the code in what someone typed, pasted or shared, such as a link or "Booking code: B7K2QX". */
export function readCode(text: string): string | null {
  const code = text.match(/shareCode=(\w+)/i)?.[1] ?? text.match(/\bcode\W+([a-z0-9]{6})\b/i)?.[1] ?? text.trim()
  return /^[a-z0-9]{5,10}$/i.test(code) ? code.toUpperCase() : null
}

const WITH_SPORTYBET = ['cm', 'gh', 'ke', 'mz', 'ng', 'tz', 'za', 'zm']

/** Which SportyBet a visitor uses. A code from one country also opens in the others. */
export function sportyBetFor(country: string | null): string {
  const code = country?.toLowerCase() ?? ''
  return WITH_SPORTYBET.includes(code) ? code : 'gh'
}

/** The link SportyBet itself shares. It opens the booking in the app or on the website. */
export const linkTo = (code: string, country: string) =>
  `https://www.sportybet.com/${country}/?shareCode=${code}&c=${country}`

// ─── The booked games ─────────────────────────────────────────────────────────
//
// In the picture that SportyBet makes, and in its slip on a phone, each game looks like this:
//
//   Draw                 3.20
//   Exeter City vs Newport County
//   1X2

const WITH_ODDS = /^(.*?)\s*(\d[\d,]*\.\d{2})\W*$/
const TEAMS = /\svs?\.?\s/i
/** A text reader can miss the 1, and SportyBet can print its "1UP" switch behind it. */
const FULL_TIME_RESULT = /^[1Il|]?\s?x\s?2\b/i
/** There can be an icon before the word. "Draw or Away" and "Draw & Over 2.5" are other bets. */
const DRAW = /^(?:\S{1,3}\s+)?draw$/i
/** The cross that removes a game from the slip. A text reader takes it for ">" or "X". */
const CROSS = /^(?:(?:[^\p{L}\p{N}]+|[x×]{1,2})\s+)+/iu

const linesOf = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean)

/** The teams, and the odds if they are for a draw. This is how people type a match on /check too. */
const matchLine = (teams: string, odds: number, isDraw: boolean) =>
  `${teams.replace(CROSS, '')}${isDraw ? ` ${odds.toFixed(2)}` : ''}`

export interface Booking {
  /** One line per match: the teams and the draw odds. A bet on something else has no odds. */
  lines: string[]
  /**
   * Whether all odds multiplied give the total in the picture. If not, a match is missing or something was
   * misread. Null when the total is not in the picture.
   */
  isExact: boolean | null
}

/** Reads the text of a booking picture, or of all screenshots of one slip. */
export function readBooking(pictures: string[]): Booking {
  /** The line of each match and what its bet pays. Two screenshots can show the same match. */
  const bets = new Map<string, number>()
  let total: number | null = null
  for (const picture of pictures) {
    const rows: Array<{ label: string; odds: number; below: string[] }> = []
    for (const line of linesOf(picture)) {
      const match = line.match(WITH_ODDS)
      if (match) rows.push({ label: match[1], odds: Number(match[2].replaceAll(',', '')), below: [] })
      else rows.at(-1)?.below.push(line)
    }
    for (const { label, odds, below } of rows) {
      if (/\bodds$/i.test(label)) total = odds
      const start = below.findIndex((line) => TEAMS.test(line))
      if (start < 0) continue
      // Long names can take two lines, so the teams go on until the kind of bet.
      const end = below.findIndex((line, i) => i > start && FULL_TIME_RESULT.test(line))
      const teams = below.slice(start, end > 0 ? end : start + 1).join(' ')
      bets.set(matchLine(teams, odds, end > 0 && DRAW.test(label)), odds)
    }
  }
  const product = [...bets.values()].reduce((all, odds) => all * odds, 1)
  return { lines: [...bets.keys()], isExact: total === null ? null : Math.abs(product / total - 1) < 0.002 }
}

/** How SportyBet writes down a booked game in the browser. Our Chrome add-on passes it on unchanged. */
interface SlipGame {
  home: string
  away: string
  sportId: string
  estimateStartTime: number
  marketInfo: { id: string }
  outcomeInfo: { id: string; odds: string }
}

const FOOTBALL = 'sr:sport:1'
const DRAW_BET = { market: '1', outcome: '2' }

/** The football games in SportyBet's slip, one line each. Their odds only count until the match starts. */
export function readSlip(slip: string, now = Date.now()): string[] {
  return (JSON.parse(slip) as SlipGame[])
    .filter((game) => game.sportId === FOOTBALL)
    .map(({ home, away, estimateStartTime, marketInfo, outcomeInfo }) => {
      const isDraw = marketInfo.id === DRAW_BET.market && outcomeInfo.id === DRAW_BET.outcome
      return matchLine(`${home} vs ${away}`, Number(outcomeInfo.odds), isDraw && estimateStartTime > now)
    })
}
