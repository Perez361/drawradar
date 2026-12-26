// Reads matches typed or pasted by hand, one per line, with the odds in the usual order:
//   Kotoko vs Hearts of Oak 2.30 2.80 3.40

import type { BookPrice } from './draw-model'

export interface TypedMatch {
  name: string
  /** Null when the line does not have three odds. */
  odds: BookPrice | null
}

export function parseMatches(text: string): TypedMatch[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const numbers = [...line.matchAll(/\d+(?:[.,]\d+)?/g)]
      // "1: 2.30  X: 2.80  2: 3.40" also has plain numbers in it, so numbers with decimals win.
      const decimals = numbers.filter((n) => /[.,]/.test(n[0]))
      const odds = (decimals.length >= 3 ? decimals : numbers).slice(-3)
      if (odds.length < 3) return { name: line, odds: null }

      const [home, draw, away] = odds.map((n) => Number(n[0].replace(',', '.')))
      const name = line.slice(0, odds[0].index).replace(/(\s+1\s*:?)?[\s,;:|–-]*$/, '')
      return { name: name || 'Your match', odds: { home, draw, away } }
    })
}
