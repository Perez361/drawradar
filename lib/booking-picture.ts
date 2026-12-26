// Reads the text of the picture SportyBet makes when a booking is shared. Each bet looks like this:
//
//   Draw                 3.20
//   Exeter City vs Newport County
//   1X2
//
// Near the top, the picture also shows all odds multiplied together. That tells us whether every
// bet was read correctly.

export interface Booking {
  /** One line per match: the teams and the draw odds. A bet on something else has no odds. */
  lines: string[]
  /** False when the odds do not give the total in the picture, so something was misread. */
  isExact: boolean
}

const WITH_ODDS = /^(.*?)\s*(\d[\d,]*\.\d{2})$/
const TEAMS = /\svs?\.?\s/i
const FULL_TIME_RESULT = /^[1Il|]\s?x\s?2$/i

export function readBooking(text: string): Booking {
  const rows: Array<{ label: string; odds: number; below: string[] }> = []
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const match = line.match(WITH_ODDS)
    if (match) rows.push({ label: match[1], odds: Number(match[2].replaceAll(',', '')), below: [] })
    else rows.at(-1)?.below.push(line)
  }

  const bets = rows.flatMap(({ label, odds, below }) => {
    const start = below.findIndex((line) => TEAMS.test(line))
    if (start < 0) return []
    // Long names can take two lines, so the teams go on until the kind of bet.
    const end = below.findIndex((line, i) => i > start && FULL_TIME_RESULT.test(line))
    const isDraw = end > 0 && /\bdraw\b/i.test(label)
    return [{ teams: below.slice(start, end > 0 ? end : start + 1).join(' '), odds, isDraw }]
  })

  const total = rows.find((row) => /\bodds$/i.test(row.label))?.odds
  const product = bets.reduce((all, bet) => all * bet.odds, 1)
  return {
    lines: bets.map((bet) => (bet.isDraw ? `${bet.teams} ${bet.odds.toFixed(2)}` : bet.teams)),
    isExact: total !== undefined && Math.abs(product / total - 1) < 0.002,
  }
}
