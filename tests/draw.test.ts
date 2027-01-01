// Run with: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BETS, betInfo, readBets, type BetPrice } from '../lib/bets.ts'
import { bet9jaBet, bet9jaPrice, bet9jaSlip, findBet9jaGame, inBet9jaCode, readBet9ja, readSid, type Bet9jaPick } from '../lib/bet9ja.ts'
import { bookmarkFor, linkTo, readBooking, readCode, readFound, readSlip, safariLinkTo, sportyBetFor } from '../lib/booking.ts'
import { readPrice } from '../lib/bsd-api.ts'
import { findXbetGame, partIn, readBet, readXbet, searchTexts, xbetBet, xbetPrice } from '../lib/xbet.ts'
import { convertBookmark, missingIn, pageFor, readAnyCode, readLegs, selectionsFor, splitStarted, type Leg } from '../lib/convert.ts'
import { PAWA_BETS } from '../lib/pawa-bets.ts'
import { chanceFromOdds, combineBookmakers, learn, predictDraw, type DrawModel } from '../lib/draw-model.ts'
import { readRow as readGoalRow } from '../lib/goal-api.ts'
import { isCompleteKey } from '../lib/keys.ts'
import { readPriceRow, readRow, type KickoffRow } from '../lib/kickoff-api.ts'
import { isOddsPapiLeague, leagueOf, oddsPapiLeague, pastResults, usualGoals } from '../lib/leagues.ts'
import { finalScore, pricesOf } from '../lib/odds-api.ts'
import { readPrices, readScore, type OddsPapiPrices } from '../lib/oddspapi.ts'
import { choosePicks, type Candidate, type CurrentPick } from '../lib/picks.ts'
import { goalsPerMatch, tipScore } from '../lib/score-tip.ts'
import { findMatch, findSameMatch, haveSameTeams, isSameMatch } from '../lib/team-names.ts'
import { buildTickets, ticketOutcome, totalOdds, type TicketMatch } from '../lib/tickets.ts'
import { parseMatches } from '../lib/typed-matches.ts'

const start: DrawModel = { intercept: -1.006, slope: 1.261, leagues: { italy_b: { shift: 0.05, weight: 900 } } }
const now = new Date('2026-12-26T12:00:00Z')
const match = (id: string, drawChance: number, kickoff = '2026-12-26T15:00:00Z'): Candidate => ({ id, league: id, drawChance, kickoff })

test('bookmaker margin is removed and one odd price does not matter', () => {
  const normal = { home: 2.5, draw: 3.2, away: 2.9 }
  const price = combineBookmakers([normal, normal, { home: 2.5, draw: 9, away: 2.9 }, normal])!
  assert.ok(Math.abs(price.fairHome + price.fairDraw + price.fairAway - 1) < 1e-9)
  assert.equal(price.draw, 3.2)
  assert.ok(price.fairDraw < 1 / 3.2, 'the fair chance is lower than 1 / odds')
  assert.equal(combineBookmakers([{ home: 0, draw: 3, away: 2 }]), null)
  assert.equal(combineBookmakers([normal, normal], 3), null)
})

test('a higher market chance and a draw-heavy league both raise the draw chance', () => {
  assert.ok(predictDraw(start, 0.32, 'x') > predictDraw(start, 0.25, 'x'))
  assert.ok(predictDraw(start, 0.3, 'italy_b') > predictDraw(start, 0.3, 'x'))
})

test('learning moves towards the results, slowly at first', () => {
  const results = (n: number, drawRate: number) =>
    Array.from({ length: n }, (_, i) => ({ league: 'x', fairDraw: 0.27, isDraw: (i % 100) < drawRate * 100 }))
  const before = predictDraw(start, 0.27, 'x')
  const afterFew = predictDraw(learn(start, results(100, 0.4)), 0.27, 'x')
  const afterMany = predictDraw(learn(start, results(10_000, 0.4)), 0.27, 'x')
  assert.ok(afterFew > before && afterFew - before < 0.02, 'a few results only nudge it')
  assert.ok(Math.abs(afterMany - 0.4) < 0.04, 'many results take over')
  assert.deepEqual(learn(start, []), start)
})

test('picks are the likeliest draws, and weak matches are skipped', () => {
  const day = [match('a', 0.31), match('b', 0.35), match('c', 0.2), match('d', 0.33)]
  assert.deepEqual(choosePicks(day, [], now).picks, [
    { id: 'b', rank: 1 },
    { id: 'd', rank: 2 },
    { id: 'a', rank: 3 },
  ])
  const busy = Array.from({ length: 40 }, (_, i) => match(`m${i}`, 0.27 + i / 1000))
  assert.equal(choosePicks(busy, [], now).picks.length, 10)
})

test('one league cannot fill the list: at most 2 in the Best 3, and 3 in the Top 10', () => {
  const egypt = Array.from({ length: 8 }, (_, i) => ({ ...match(`egypt${i}`, 0.38 - i / 1000), league: 'Egypt' }))
  const all = [...egypt, match('zambia', 0.34), match('uganda', 0.33)]
  const ids = (current: CurrentPick[] = []) => choosePicks(all, current, now).picks.map((p) => `${p.rank} ${p.id}`)
  assert.deepEqual(ids(), ['1 egypt0', '2 egypt1', '3 zambia', '4 egypt2', '5 uganda'])
  const playing = { id: 'x', league: 'Egypt', kickoff: '2026-12-26T11:00:00Z', rank: 2 }
  assert.deepEqual(ids([playing]), ['1 egypt0', '3 zambia', '4 egypt1', '5 uganda'], 'a match that is playing counts too')
})

test('a league that drew more often than its odds expect starts with a small plus', () => {
  const priced = (league: string) => Array.from({ length: 10 }, () => ({ league, fairDraw: 0.3, isDraw: null }))
  const model = learn(start, [...priced('Senegal: Ligue 1'), ...priced('Ghana: Premier League'), ...priced('new')], pastResults(['Senegal: Ligue 1', 'Ghana: Premier League', 'new']))
  const chance = (league: string) => predictDraw(model, 0.3, league)
  assert.ok(chance('Senegal: Ligue 1') > chance('new') + 0.01)
  assert.ok(chance('Ghana: Premier League') < chance('new') - 0.005)
  assert.ok(chance('Senegal: Ligue 1') < 0.36, 'the odds still decide most of it')
  assert.equal(model.intercept, start.intercept, 'matches without a result teach nothing else')
})

test('a pick is locked once its match has started, others can still be replaced', () => {
  const current = [
    { id: 'started', league: 'x', kickoff: '2026-12-26T11:00:00Z', rank: 1 },
    { id: 'weaker', league: 'y', kickoff: '2026-12-26T18:00:00Z', rank: 2 },
  ]
  const better = Array.from({ length: 9 }, (_, i) => match(`new${i}`, 0.4 - i / 100))
  const choice = choosePicks([...better, match('weaker', 0.27), match('late', 0.5, '2026-12-26T11:30:00Z')], current, now)
  assert.ok(!choice.picks.some((p) => p.rank === 1), 'rank 1 belongs to the locked pick')
  assert.ok(!choice.picks.some((p) => p.id === 'late'), 'a match that has started is never picked')
  assert.deepEqual(choice.dropped, ['weaker'])
})

test('there are never more costly picks than allowed, and the ones already playing count too', () => {
  const costly = (id: string, chance: number, kickoff?: string) => ({ ...match(id, chance, kickoff), isCostly: true })
  const all = [costly('a', 0.4), costly('b', 0.39), costly('c', 0.38), match('d', 0.3), match('e', 0.29)]
  const chosen = (max?: number, current: CurrentPick[] = []) => choosePicks(all, current, now, max).picks.map((p) => p.id)

  assert.deepEqual(chosen(), ['a', 'b', 'c', 'd', 'e'])
  assert.deepEqual(chosen(2), ['a', 'b', 'd', 'e'], 'the best ones stay')
  assert.deepEqual(chosen(0), ['d', 'e'])
  const playing = { id: 'x', league: 'x', kickoff: '2026-12-26T11:00:00Z', rank: 1, isCostly: true }
  assert.deepEqual(chosen(2, [playing]), ['a', 'd', 'e'])
  assert.deepEqual(chosen(1, [playing]), ['d', 'e'])
})

test('the correct score is 0-0 where few goals are scored, and 1-1 elsewhere', () => {
  const tip = (league: string, results: number[] = []) => tipScore(0.34, goalsPerMatch(usualGoals(league), results))
  for (const league of ['Senegal: Ligue 1', 'Ethiopia: Premier League', 'tunisia_ligue_1']) {
    assert.equal(tip(league).goals, 0, league)
  }
  for (const league of ['morocco_botola_pro', 'soccer_epl', 'Rwanda: Premier League', 'Albania: Superliga']) {
    assert.equal(tip(league).goals, 1, league)
  }
  // Checked against 170,000 results: 1-1 is 47% of the draws in most leagues, and 0-0 is 53% in Senegal.
  assert.ok(Math.abs(tip('soccer_epl').chance - 0.34 * 0.47) < 0.002)
  assert.ok(Math.abs(tip('Senegal: Ligue 1').chance - 0.34 * 0.53) < 0.002)
})

test('our own results can change the correct score of a league, but not after a few matches', () => {
  const tip = (league: string, results: number[]) => tipScore(0.34, goalsPerMatch(usualGoals(league), results)).goals
  const goals = (matches: number, each: number) => Array.from({ length: matches }, () => each)
  assert.equal(tip('soccer_epl', goals(20, 1)), 1)
  assert.equal(tip('Senegal: Ligue 1', goals(20, 3)), 0)
  assert.equal(tip('Senegal: Ligue 1', goals(200, 3)), 1)
  assert.equal(tip('Albania: Superliga', goals(5, 1)), 1, 'also in a league that is new to us')
  assert.equal(tip('Albania: Superliga', goals(30, 1)), 0, 'but there it learns faster')
})

test('scores and prices are read by team name, not by position', () => {
  const base = { id: '1', sport_key: 'x', commence_time: '', home_team: 'Rovers', away_team: 'United' }
  const scores = [{ name: 'United', score: '1' }, { name: 'Rovers', score: '2' }]
  assert.deepEqual(finalScore({ ...base, completed: true, scores }), { home: 2, away: 1 })
  assert.equal(finalScore({ ...base, completed: false, scores }), null)
  assert.equal(finalScore({ ...base, completed: true, scores: null }), null)

  const outcomes = [{ name: 'Draw', price: 3.1 }, { name: 'United', price: 2.8 }, { name: 'Rovers', price: 2.6 }]
  const books = [
    { key: 'good', markets: [{ key: 'h2h', outcomes }] },
    { key: 'no draw price', markets: [{ key: 'h2h', outcomes: outcomes.slice(1) }] },
  ]
  assert.deepEqual(pricesOf({ ...base, bookmakers: books }), [{ home: 2.6, draw: 3.1, away: 2.8 }])
})

test('Bzzoiro prices ignore in-play odds and need all three outcomes', () => {
  const row = (outcome: string, decimal_odds: number | null, is_live: boolean | null = null) => ({
    outcome,
    decimal_odds,
    is_live,
    bookmaker_count: 30,
  })
  const before = [row('HOME', 2.4), row('DRAW', 2.72), row('AWAY', 3.3)]
  const live = [row('HOME', 9, true), row('DRAW', 1.2, true), row('AWAY', 9, true)]
  assert.deepEqual(readPrice([...live, ...before]), { price: { home: 2.4, draw: 2.72, away: 3.3 }, books: 30 })
  assert.equal(readPrice([row('HOME', 2.4), row('DRAW', null), row('AWAY', 3.3)]), null)
  assert.equal(readPrice([]), null)
})

test('typed matches are read in the ways people write them', () => {
  const odds = { home: 2.3, draw: 2.8, away: 3.4 }
  for (const line of [
    'Kotoko vs Hearts 2.30 2.80 3.40',
    'Kotoko vs Hearts, 2,30, 2,80, 3,40',
    'Kotoko vs Hearts - 2.30/2.80/3.40',
    'Kotoko vs Hearts 1: 2.30 X: 2.80 2: 3.40',
    'Kotoko vs Hearts\t2.30\t2.80\t3.40',
  ]) {
    assert.deepEqual(parseMatches(line), [{ line, name: 'Kotoko vs Hearts', odds }], line)
  }
  const numbered = parseMatches('Club 1900 vs B 2.5 3 2.9')[0]
  assert.equal(numbered.name, 'Club 1900 vs B')
  assert.deepEqual(numbered.odds, { home: 2.5, draw: 3, away: 2.9 })
  assert.equal(parseMatches('  2.30 2.80 3.40')[0].name, '')
  assert.equal(parseMatches('Kotoko vs Hearts')[0].odds, null)
  assert.deepEqual(parseMatches('Kotoko vs Hearts 2.80')[0].odds, { home: null, draw: 2.8, away: null }, 'only the draw odds')
  assert.equal(parseMatches('Kotoko vs Hearts 2.30 2.80')[0].odds, null)
  assert.equal(parseMatches('a 2 3 4\n\n  \nb 2 3 4').length, 2)
  assert.equal(parseMatches('2.30 2.80 3.40\n2.10 2.90 3.70').length, 2, 'odds without names')
  assert.deepEqual(parseMatches('Football\nToday\nSign in'), [])

  const [unfinished, typo, next] = parseMatches('Medeama vs Aduana\nTeam A vs Team B 2.1 21 3.5\n2.30 2.80 3.40')
  assert.equal(unfinished.odds, null)
  assert.deepEqual([typo.name, typo.odds?.draw], ['Team A vs Team B', 21], 'a typing mistake never takes odds from the next line')
  assert.equal(typo.line, 'Team A vs Team B 2.1 21 3.5')
  assert.deepEqual([next.name, next.odds?.draw], ['', 2.8])
})

test('matches are read from text copied from a bookmaker page', () => {
  const expected = [
    { name: 'Asante Kotoko vs Hearts of Oak', odds: { home: 2.3, draw: 2.8, away: 3.4 } },
    { name: 'MC Alger vs USM Alger', odds: { home: 2.35, draw: 2.75, away: 3.5 } },
  ]
  const read = (text: string) => parseMatches(text).map(({ name, odds }) => ({ name, odds }))
  const pages = {
    'each part on its own line, with a goals market after it':
      'Football\nToday\nGhana - Premier League\n1\nX\n2\nOver\nUnder\n15:00\nID: 23456\nAsante Kotoko\nHearts of Oak\n2.30\n2.80\n3.40\n2.5\n1.95\n1.75\n+98\n' +
      'Algeria - Ligue 1\n26/12 17:00\nID: 23457\nMC Alger\nUSM Alger\n2.35\n2.75\n3.50\n2.5\n2.10\n1.65\n+101\nLoad more',
    'table cells': '15:00\nAsante Kotoko\nHearts of Oak\t2.30\n2.80\n3.40\t2.5\n1.95\n1.75\n17:00\nMC Alger\nUSM Alger\t2.35\n2.75\n3.50\t+101',
    'the odds between the teams': 'Ghana Premier League\nAsante Kotoko\n2.30 2.80 3.40\nHearts of Oak\nLigue 1\nMC Alger\n2.35 2.75 3.50\nUSM Alger',
    'one row per match': '15:00 23456 Asante Kotoko vs Hearts of Oak 2.30 2.80 3.40 2.5 1.95 1.75 +98\n17:00 23457 MC Alger vs USM Alger 2.35 2.75 3.50',
  }
  for (const [layout, text] of Object.entries(pages)) assert.deepEqual(read(text), expected, layout)
})

test('typed odds give the same chance as the picks, and odds that cannot be right give none', () => {
  const odds = { home: 2.6, draw: 2.7, away: 3.1 }
  assert.equal(chanceFromOdds(start, odds), predictDraw(start, combineBookmakers([odds])!.fairDraw, 'unknown league'))
  assert.equal(chanceFromOdds(start, { home: 2.1, draw: 21, away: 3.5 }), null)
  const fromDrawOnly = chanceFromOdds(start, { ...odds, home: null, away: null })!
  assert.ok(Math.abs(fromDrawOnly - chanceFromOdds(start, odds)!) < 0.02, 'the draw odds alone come close')
})

test('a typed match finds the real one and never another one', () => {
  const real = (home_team: string, away_team: string, kickoff = '2026-12-26T15:00:00+00:00') => ({ home_team, away_team, kickoff })
  const day = [
    real('Manchester United', 'West Bromwich Albion'),
    real('US Ben Guerdane', 'Espérance Sportive De Tunis'),
    real('Al-Ahli', 'Al-Ittihad'),
    real('Bodø/Glimt', 'Rosenborg BK', '2026-12-27T00:30:00+00:00'),
  ]
  const find = (name: string, match_date = '2026-12-26', list = day) => findMatch({ name, match_date }, list)?.home_team ?? null
  assert.equal(find('Man Utd vs West Brom'), 'Manchester United')
  assert.equal(find('15:00 US Ben Guerdane - ES Tunis'), 'US Ben Guerdane')
  assert.equal(find('Bodo Glimt v Rosenborg'), 'Bodø/Glimt', 'the next day in UTC')

  assert.equal(find('Man Utd vs Chelsea'), null)
  assert.equal(find('West Brom vs Man Utd'), null, 'home and away the other way round')
  assert.equal(find('Al Ahli Tripoli vs Al Ittihad'), null, 'another club with almost the same name')
  assert.equal(find('Man Utd vs West Brom', '2026-12-28'), null, 'another day')
  assert.equal(find('Man Utd vs West Brom', '2026-12-26', [...day, day[0]]), null, 'not certain which one')
})

test('typed matches are found although the other source writes the names differently', () => {
  const real = (home_team: string, away_team: string) => ({ home_team, away_team, kickoff: '2026-12-26T15:00:00Z' })
  const day = [
    real('US Bougouba', 'Binga'),
    real('USM Oujda', 'Chabab Atl. Khenifra'),
    real('Wally Daan', 'Teungueth'),
    real('Manchester United U21', 'Chelsea U21'),
    real('Wydad AC', 'Hassania Agadir'),
    real('CSKA 1948 Sofia', 'Lok. Sofia'),
  ]
  const find = (name: string) => findMatch({ name, match_date: '2026-12-26' }, day)?.home_team ?? null
  assert.equal(find('Union Sportive Bougouba vs Binga FC'), 'US Bougouba')
  assert.equal(find('US Musulmane Oujda vs Chabab Atlas Khenifra'), 'USM Oujda')
  assert.equal(find('Walidaan Dkr vs Teungueth FC'), 'Wally Daan')
  assert.equal(find('Manchester United vs Chelsea'), null, 'the first teams, not the youth teams')
  assert.equal(find('Wydad Fes vs Hassania Agadir'), null, 'Wydad is the name of several clubs')
  assert.equal(find('CSKA Sofia vs FK Septemvri Sofia'), null, 'another derby in the same city')
})

test('the same match is found in another source by its country, time and teams', () => {
  const at = (time: string, country: string, home_team: string, away_team: string) => ({
    kickoff: `2026-12-27T${time}:00Z`, country, home_team, away_team,
  })
  const theirs = [
    at('12:00', 'Ethiopia', 'Negelle Arsi', 'Fasil Ketema'),
    at('15:00', 'Ethiopia', 'Sidama Bunna', 'Kedus Giorgis'),
    at('16:00', 'World', 'Al-Nassr', 'Al-Wasl FC'),
    at('18:00', 'Morocco', 'Wydad AC', 'Hassania Agadir'),
    at('18:00', 'Spain', 'Celta de Vigo II', 'Cordoba'),
    at('20:00', 'Nigeria', 'Kaduna United', 'Nembe United'),
  ]
  const find = (time: string, country: string, home: string, away: string) =>
    findSameMatch(at(time, country, home, away), theirs)?.home_team ?? null
  assert.equal(find('12:00', 'Ethiopia', 'Negelle Arsi', 'Fasil Kenema SC'), 'Negelle Arsi')
  assert.equal(find('15:00', 'Ethiopia', 'Sidama Bunna SC', 'Saint George SC'), 'Sidama Bunna')
  assert.equal(find('16:00', 'International', 'Al Nassr Club', 'Al Wasl FC'), 'Al-Nassr')
  assert.equal(find('18:00', 'Morocco', 'Wydad Casablanca', "Hassania d'Agadir"), 'Wydad AC')

  assert.equal(find('12:00', 'Egypt', 'Negelle Arsi', 'Fasil Kenema SC'), null, 'another country')
  assert.equal(find('18:00', 'Morocco', 'Wydad Fes', 'Ittihad Khemisset'), null, 'another club')
  assert.equal(find('18:00', 'Spain', 'Celta de Vigo', 'Cordoba'), null, 'the first team, not the B team')
  assert.equal(find('20:00', 'Nigeria', 'Katsina United', 'Nasarawa United'), null, '"United" alone says nothing')
})

test('a SportyBet booking is read from the text of its picture', () => {
  // What the text reader made of a real picture, with a long name and another kind of bet added.
  const picture = (total: string) => `[==
Booking Code
Odds ${total}
Max Bonus 8.00%
Example Bet
Stake 100.00
Payout 67,561.68
Selections
&) Draw 3.20
Exeter City vs Newport County
1X2
@) Draw 2.70
Vision FC (GHA) vs Asante Kotoko
1X2
® Draw 2.50
Union Sportive de la Medina d'Alger vs Olympique
Akbou
1X2
&) Home 2.00
CODM Meknes vs Maghreb AS de Fes
1X2
`
  assert.deepEqual(readBooking([picture('43.20')]), {
    lines: [
      'Exeter City vs Newport County 3.20',
      'Vision FC (GHA) vs Asante Kotoko 2.70',
      "Union Sportive de la Medina d'Alger vs Olympique Akbou 2.50",
      'CODM Meknes vs Maghreb AS de Fes',
    ],
    isExact: true,
  })
  assert.equal(readBooking([picture('48.60')]).isExact, false, 'one of the odds was misread')
  assert.deepEqual(readBooking(['a holiday photo']), { lines: [], isExact: null })
})

test('a screenshot of the SportyBet slip is read too', () => {
  // What the text reader made of a real one. The crosses to remove a game come out as ">" or "X".
  const screenshot = `(® (Rear) sw) GHS 12.50
<%= My Pins [ETE J
Single Multiple System
® Away 1.04
> Fleetwood Town vs Arsenal
x2 - BG
© Draw 3.60
XX Everton vs Newcastle
x2
© Home or Draw 1.22
X Hearts of Oak vs Medeama SC
Double Chance
© Draw 2.10
X Zakho FC vs Duhok FC
1st Half - 1X2
© Draw & Over 2.5 9.00
X Al Ahly SC vs Zamalek SC
1X2 & Over/Under
© Draw 3.99
Book Bet Place Bet
About to pay 100.00
`
  assert.deepEqual(readBooking([screenshot]), {
    lines: [
      'Fleetwood Town vs Arsenal',
      'Everton vs Newcastle 3.60',
      'Hearts of Oak vs Medeama SC',
      'Zakho FC vs Duhok FC',
      'Al Ahly SC vs Zamalek SC',
    ],
    isExact: null,
  })
})

test('several screenshots of one slip are read as one', () => {
  const top = '® Draw 2.50\nX Ethiopian Medhin vs Halaba Ketema\n1X2\n® Draw 3.00\nX Bamako vs Football Elite\n1X2'
  const bottom = 'X Bamako vs Football Elite\n1X2\n® Draw 3.00\n> Bamako vs Football Elite\n1X2\n® Away 2.00\nX Bombada vs Hawks FC\n1X2 - 1UP\nTotal Odds 15.00'
  const lines = ['Ethiopian Medhin vs Halaba Ketema 2.50', 'Bamako vs Football Elite 3.00', 'Bombada vs Hawks FC']
  assert.deepEqual(readBooking([top, bottom]), { lines, isExact: true })
  assert.equal(readBooking([top]).isExact, null)
  assert.equal(readBooking([bottom]).isExact, false, 'the total is for all three')
})

test('a booking code is found on its own, in a link and in a message', () => {
  assert.equal(readCode(' b7k2qx '), 'B7K2QX')
  assert.equal(readCode('Bet with me https://www.sportybet.com/ng/m/?shareCode=B7K2QX&c=ng'), 'B7K2QX')
  assert.equal(readCode('35+ ODDS 🤩 - For today’s games Booking Code: B7K2QX👉🏾 https://t.co/fLoz4wrNVh'), 'B7K2QX')
  assert.equal(readCode('Kotoko vs Hearts'), null)
  assert.equal(readCode(''), null)
  assert.equal(linkTo('B7K2QX', sportyBetFor('NG')), 'https://www.sportybet.com/ng/?shareCode=B7K2QX&c=ng')
  assert.equal(sportyBetFor('US'), 'gh')
  assert.equal(sportyBetFor(null), 'gh')
})

test('the slip from the Chrome add-on gives draw odds only for draw bets on matches to come', () => {
  const now = Date.parse('2026-12-28T12:00:00Z')
  const game = (home: string, changes: { market?: string; outcome?: string; sport?: string; start?: string } = {}) => ({
    key: '',
    home,
    away: 'Halaba Ketema',
    sportId: changes.sport ?? 'sr:sport:1',
    estimateStartTime: Date.parse(changes.start ?? '2026-12-28T12:30:00Z'),
    marketInfo: { id: changes.market ?? '1' },
    outcomeInfo: { id: changes.outcome ?? '2', odds: '2.50' },
  })
  const slip = [
    game('Ethiopian Medhin'),
    game('Home win', { outcome: '1' }),
    game('First half', { market: '60' }),
    game('Started', { start: '2026-12-28T11:30:00Z' }),
    game('Basketball', { sport: 'sr:sport:2' }),
  ]
  assert.deepEqual(readSlip(JSON.stringify(slip), now), [
    'Ethiopian Medhin vs Halaba Ketema 2.50',
    'Home win vs Halaba Ketema',
    'First half vs Halaba Ketema',
    'Started vs Halaba Ketema',
  ])
  assert.deepEqual(readSlip('[]', now), [])
})

test('the iPhone bookmark brings the games of the opened code from SportyBet’s page', () => {
  const now = Date.parse('2026-12-28T12:00:00Z')
  const game = (n: number, home: string) => ({
    key: `sr:sport:1_sr:match:${n}_1_2`,
    home,
    away: 'Vipers & “Co” 100%',
    sportId: 'sr:sport:1',
    estimateStartTime: Date.parse('2026-12-28T13:00:00Z'),
    tournamentName: 'Premier League',
    marketInfo: { id: '1', desc: '1X2' },
    outcomeInfo: { id: '2', odds: '2.75', desc: 'Draw' },
  })
  const [older, first, second] = [game(1, 'Older FC'), game(2, 'NEC FC'), game(3, 'Medhin')]

  /** Runs the bookmark the way Safari does on SportyBet's page, and reads the address it opens. */
  const tap = (storage: Record<string, unknown>, asked: string, files: string[] = []) => {
    const program = bookmarkFor('https://example.com/check')
    assert.match(program, /^javascript:[^\s"%#\\\\]+$/, 'nothing that Safari could change')
    const location = { search: `?shareCode=${asked}&c=gh`, href: '' }
    const localStorage = {
      booking_code: storage.booking_code,
      getItem: (name: string) => (name in storage ? JSON.stringify(storage[name]) : null),
    }
    const performance = { getEntriesByType: () => files.map((name) => ({ name })) }
    new Function('location', 'localStorage', 'performance', decodeURIComponent(program.slice('javascript:'.length)))(location, localStorage, performance)
    const [page, found] = location.href.split('#slip=')
    assert.equal(page, 'https://example.com/check')
    assert.ok(!decodeURIComponent(found).includes('Premier League'), 'only what is needed')
    return readFound(decodeURIComponent(found), now)
  }

  const lineOf = (home: string) => `${home} vs Vipers & “Co” 100% 2.75`
  const slip = { booking_code: 'B7K2QX', wapBetslips: [older, first, second], 'share-code-loaded-selections': [first, second] }
  const itsGames = [lineOf('NEC FC'), lineOf('Medhin')]
  assert.deepEqual(tap(slip, 'B7K2QX'), { lines: itsGames, code: 'B7K2QX', failed: null })
  assert.deepEqual(tap(slip, 'EXPIRD'), { lines: itsGames, code: 'B7K2QX', failed: 'EXPIRD' })
  const typedThere = ['https://www.sportybet.com/api/gh/orders/share/OLDER1?_t=1', 'https://www.sportybet.com/api/gh/orders/share/B7K2QX?_t=2']
  assert.equal(tap(slip, 'OLDER1', typedThere).failed, null, 'the next code was typed at SportyBet')
  assert.deepEqual(tap({ betslips: [older] }, ''), { lines: [lineOf('Older FC')], code: null, failed: null }, 'a slip made by hand')
  assert.deepEqual(tap({}, ''), { lines: [], code: null, failed: null })
  assert.equal(safariLinkTo('B7K2QX', 'gh'), 'https://www.sportybet.com/gh/m/?shareCode=B7K2QX&c=gh')
})

test('two sources can write the same teams differently, but other teams never pass', () => {
  const same = (a: string, b: string) => {
    const [[ah, aa], [bh, ba]] = [a, b].map((m) => m.split(' - '))
    return haveSameTeams({ home_team: ah, away_team: aa }, { home_team: bh, away_team: ba })
  }
  assert.ok(same('Wolverhampton Wanderers - Swansea City', 'Wolverhampton - Swansea City'))
  assert.ok(same('KV Kortrijk - Cercle Brugge KSV', 'KV Kortrijk - Cercle Brugge'))
  assert.ok(same('Wolverhampton Wanderers - Brighton', 'Wolverhampton - Brighton & Hove Albion'), 'each team in its own way')
  assert.ok(!same('Manchester United - Everton', 'Manchester City - Everton'))
  assert.ok(!same('Everton - Swansea City', 'Swansea City - Everton'), 'home and away the other way round')
})

test('OddsPapi leagues are followed all over the world, except youth, women, friendlies and simulations', () => {
  const followed: Array<[string, string, string]> = [
    ['Ghana', 'Premier League', 'Ghana: Premier League'],
    ['Algeria', 'Ligue 2, Group Centre-East', 'Algeria: Ligue 2, Group Centre-East'],
    ["Côte d'Ivoire", 'Ligue 1', 'Ivory Coast: Ligue 1'],
    ['Türkiye Amateur', '2. Lig, Red Group', 'Turkey: 2. Lig, Red Group'],
    ['Germany Amateur', 'Regionalliga Nord', 'Germany: Regionalliga Nord'],
    ['Republic of Korea', 'K League 2', 'South Korea: K League 2'],
    ['Iran', 'Azadegan League', 'Iran: Azadegan League'],
    ['Mexico', 'Liga de Expansión MX', 'Mexico: Liga de Expansión MX'],
    ['International Clubs', 'CAF Confederations Cup', 'International: CAF Confederations Cup'],
  ]
  for (const [place, league, key] of followed) assert.equal(oddsPapiLeague(place, league), key)

  const leftOut: Array<[string, string]> = [
    ['Ghana', "Women's Premier League"],
    ['Germany', 'Frauen-Bundesliga'],
    ['Algeria', 'U21 League'],
    ['Senegal', 'Championnat U-17'],
    ['Spain', 'U19 Division de Honor Juvenil'],
    ['South Africa', 'Diski Challenge'],
    ['England', 'Professional Development League'],
    ['Argentina', 'Reserve League'],
    ['International Clubs', 'Club Friendly Games'],
    ['Simulated Reality', 'LaLiga SRL'],
  ]
  for (const [place, league] of leftOut) assert.equal(oddsPapiLeague(place, league), null, league)
})

test('a league from OddsPapi is shown with its country and flag', () => {
  assert.deepEqual(leagueOf('Ghana: Premier League'), { name: 'Premier League', country: 'Ghana', flag: '🇬🇭' })
  assert.deepEqual(leagueOf('Egypt: Cup: Final'), { name: 'Cup: Final', country: 'Egypt', flag: '🇪🇬' })
  const flags = ['Iran', 'France', 'Germany', 'Serbia', 'Turkey', 'Ivory Coast', 'DR Congo', 'England', 'International', 'Atlantis']
  assert.equal(flags.map((country) => leagueOf(`${country}: League`).flag).join(' '), '🇮🇷 🇫🇷 🇩🇪 🇷🇸 🇹🇷 🇨🇮 🇨🇩 🏴󠁧󠁢󠁥󠁮󠁧󠁿 🌍 ⚽')
  assert.equal(leagueOf('soccer_epl').country, 'England')
  assert.equal(leagueOf('something_old').name, 'something_old')
  assert.ok(isOddsPapiLeague('Ghana: Premier League') && !isOddsPapiLeague('morocco_botola_pro'))
})

test('the same match is recognised in two sources, also when the kick-off differs a little', () => {
  const at = (time: string, home_team: string, away_team: string) => ({ kickoff: `2026-12-27T${time}:00Z`, home_team, away_team })
  const ours = at('15:00', 'CODM Meknès', 'Maghreb Fes')
  assert.ok(isSameMatch(ours, at('15:30', 'CODM Meknes', 'Maghreb AS de Fes')))
  assert.ok(!isSameMatch(ours, at('17:00', 'CODM Meknes', 'Maghreb AS de Fes')))
  assert.ok(!isSameMatch(ours, at('15:00', 'CODM Meknes', 'Raja Casablanca')))
})

test('OddsPapi prices are only used when all three can be relied on', () => {
  const at = (price: number, active = true) => ({ players: { '0': { active, price } } })
  const match = (book: object = {}, bet: object = {}, draw = at(2.8)): OddsPapiPrices => ({
    fixtureId: 'id1',
    bookmakerOdds: {
      '1xbet': {
        bookmakerIsActive: true,
        suspended: false,
        markets: { '101': { marketActive: true, outcomes: { '103': at(3.4), '101': at(2.3), '102': draw }, ...bet } },
        ...book,
      },
    },
  })
  assert.deepEqual(readPrices(match()), { home: 2.3, draw: 2.8, away: 3.4 })
  assert.equal(readPrices(match({ suspended: true })), null)
  assert.equal(readPrices(match({ bookmakerIsActive: false })), null)
  assert.equal(readPrices(match({ markets: {} })), null)
  assert.equal(readPrices(match({}, { marketActive: false })), null)
  assert.equal(readPrices(match({}, {}, at(2.8, false))), null)
  assert.equal(readPrices(match({}, { outcomes: { '101': at(2.3), '103': at(3.4) } })), null)
  assert.equal(readPrices({ fixtureId: 'id1' }), null)
})

test('OddsPapi scores count after 90 minutes, not after extra time', () => {
  const goals = (home: number, away: number) => ({ participant1Score: home, participant2Score: away })
  const periods = { p1: goals(0, 1), fulltime: goals(1, 1), result: goals(2, 1) }
  assert.deepEqual(readScore({ scores: { periods } }), { home: 1, away: 1 })
  assert.deepEqual(readScore({ scores: periods }), { home: 1, away: 1 })
  assert.deepEqual(readScore({ scores: { periods: { result: goals(0, 0) } } }), { home: 0, away: 0 })
  assert.equal(readScore({ scores: { periods: { p1: goals(0, 1) } } }), null)
  assert.equal(readScore({ scores: {} }), null)
})

test('KickoffAPI scores count after 90 minutes, and only when the match is over', () => {
  const row = (short: string, home: number | null, away: number | null): KickoffRow => ({
    fixture: { id: 7, date: '2026-12-26T16:00:00+00:00', status: { short } },
    league: { country: 'Mali' },
    teams: { home: { name: 'Derby Academie' }, away: { name: 'Onze Créateurs' } },
    score: { fulltime: { home, away } },
  })
  const score = (...args: Parameters<typeof row>) => readRow(row(...args))[0].score
  assert.deepEqual(readRow(row('FT', 3, 1)), [
    { id: 7, kickoff: '2026-12-26T16:00:00+00:00', country: 'Mali', home_team: 'Derby Academie', away_team: 'Onze Créateurs', score: { home: 3, away: 1 } },
  ])
  assert.deepEqual(score('AET', 1, 1), { home: 1, away: 1 })
  assert.deepEqual(score('PEN', 0, 0), { home: 0, away: 0 })
  for (const status of ['NS', '2H', 'HT', 'PST', 'CANC', 'ABD', 'AWD']) assert.equal(score(status, 3, 0), null, status)
  assert.equal(score('FT', null, null), null)
  assert.deepEqual(readRow({ ...row('FT', 1, 0), teams: { home: { name: '' }, away: { name: 'X' } } }), [])
})

test('KickoffAPI prices of one bookmaker need all three outcomes of the full match', () => {
  const values = [{ value: 'Home', odd: '3.10' }, { value: 'Draw', odd: '2.54' }, { value: 'Away', odd: '2.55' }]
  assert.deepEqual(readPriceRow({ betTypeId: 1, values }), [{ home: 3.1, draw: 2.54, away: 2.55 }])
  assert.deepEqual(readPriceRow({ betTypeId: 3, values }), [], 'another bet')
  assert.deepEqual(readPriceRow({ betTypeId: 1, values: values.slice(1) }), [])
})

test('past draws are found for leagues by key and by name, but never for a cup', () => {
  const keys = ['Senegal: Ligue 1', 'Zimbabwe: Premier Soccer League', 'Kenya: Super League', 'Kenya: Premier League Cup', 'Zimbabwe: Division One', 'x']
  const known = pastResults(keys)
  assert.deepEqual(Object.keys(known), keys.slice(0, 3))
  assert.deepEqual(known['Senegal: Ligue 1'], { draws: 252, matches: 600 })
})

test('a key that was copied with its dots is not complete', () => {
  for (const key of ['abc_Def-123', ' abc123\n', 'eyJ0.a-b_c+/=']) assert.ok(isCompleteKey(key), key)
  for (const key of ['ft_default_5b6••••••', 'abc…xyz', 'abc\n123', '']) assert.ok(!isCompleteKey(key), key)
})

test('GOAL API scores count after 90 minutes, and only when they are final', () => {
  const row = (matchStatus: string, home: string | null, away: string | null) => ({
    kickoffUtc: '2026-12-26T16:30:00.000Z', countryName: 'Senegal', homeTeamName: 'Wally Daan', awayTeamName: 'Teungueth',
    matchStatus, homeTeamFtScore: home, awayTeamFtScore: away, homeTeamScore: '0', awayTeamScore: '0',
  })
  const score = (...args: Parameters<typeof row>) => readGoalRow(row(...args))[0].score
  assert.deepEqual(readGoalRow(row('FINISHED', '1', '2')), [
    { kickoff: '2026-12-26T16:30:00.000Z', country: 'Senegal', home_team: 'Wally Daan', away_team: 'Teungueth', score: { home: 1, away: 2 } },
  ])
  assert.deepEqual(score('AFTER_ET', '1', '1'), { home: 1, away: 1 })
  assert.deepEqual(score('AFTER_PEN', '0', '0'), { home: 0, away: 0 })
  for (const status of ['SCHEDULED', 'LIVE', 'POSTPONED', 'CANCELLED', 'ABANDONED', 'AWARDED']) assert.equal(score(status, '3', '0'), null, status)
  assert.equal(score('FINISHED', null, null), null, 'the 90 minutes score is not in yet')
  assert.equal(score('FINISHED', '', ''), null)
  assert.deepEqual(readGoalRow({ ...row('FINISHED', '1', '0'), awayTeamName: null }), [])
})

test('countries are recognised under the names that other sources use', () => {
  const at = (country: string) => ({ kickoff: '2026-12-27T14:00:00Z', country, home_team: 'Alpha Town', away_team: 'Omega Rovers' })
  const other = { ...at(''), home_team: 'Alfa Town', away_team: 'Omega' }
  const same = (ours: string, theirs: string) => findSameMatch(at(ours), [{ ...other, country: theirs }]) !== null
  for (const [ours, theirs] of [
    ['South Korea', 'Korea Republic'], ['China', 'China PR'], ['Ireland', 'Republic of Ireland'], ['DR Congo', 'Congo-DR'],
    ['International', 'intl'], ['Africa', 'World'], ['Czechia', 'Czech Republic'], ['Ivory Coast', 'Ivory-Coast'],
  ]) assert.ok(same(ours, theirs), `${ours} = ${theirs}`)
  assert.ok(!same('Congo', 'Congo DR'))
  assert.ok(!same('Ireland', 'Northern Ireland'))
})

const ticketMatch = (id: string, bets: Array<[BetPrice['bet'], number]>, margin = 1.07): TicketMatch => ({
  id, kickoff: '2026-12-30T15:00:00Z', bets: bets.map(([bet, odds]) => ({ bet, odds, fair: 1 / odds / margin })),
})

test('tickets mix different kinds of bets, come close to their target, and use no match twice', () => {
  const day = Array.from({ length: 40 }, (_, i) =>
    ticketMatch(`m${i}`, [['home', 1.3 + i / 40], ['home_draw', 1.16 + i / 100], ['over_1.5', 1.2 + i / 90], ['away_scores', 1.25 + i / 80], ['home_-1.5', 1.8 + i / 50]]))
  const tickets = buildTickets(day)
  assert.deepEqual(tickets.map((t) => t.target), [2, 3, 4, 5])
  for (const { target, games } of tickets) {
    assert.ok(games.length === 3 || games.length === 4)
    assert.equal(new Set(games.map((g) => betInfo(g.bet).kind)).size, games.length)
    assert.ok(totalOdds(games) >= target * 0.97 && totalOdds(games) <= target * 1.12, `${target}: ${totalOdds(games)}`)
  }
  const ids = tickets.flatMap((t) => t.games.map((g) => g.id))
  assert.equal(new Set(ids).size, ids.length)
})

test('without other odds a ticket has teams to win, and it prefers a small margin', () => {
  const fair = ['a', 'b'].map((id) => ticketMatch(id, [['home', 1.42]], 1.05))
  const dear = ['c', 'd', 'e'].map((id) => ticketMatch(id, [['home', 1.42]], 1.12))
  assert.deepEqual(buildTickets([...dear, ...fair], [2])[0].games.map((g) => g.id), ['a', 'b'])
  assert.deepEqual(buildTickets([ticketMatch('a', [['home', 1.4]])]), [])
  assert.deepEqual(buildTickets([]), [])
})

test('a new ticket never has an under bet, even if its odds were saved earlier', () => {
  const day = Array.from({ length: 12 }, (_, i) => ticketMatch(`m${i}`, [['under_3.5', 1.42]], 1.02))
  assert.deepEqual(buildTickets(day), [])
})

test('a ticket takes SportyBet matches first, also when others are worth more', () => {
  const matches = (name: string, worth: number, onSportyBet: boolean) =>
    (['home', 'home_draw', 'over_1.5', 'away_scores'] as const).map((bet, i) => ({
      ...ticketMatch(`${name}${i}`, [[bet, 1.2]], worth),
      onSportyBet,
    }))
  const [ticket] = buildTickets([...matches('other', 1.04, false), ...matches('sporty', 1, true)], [2])
  assert.ok(ticket.games.every((g) => g.id.startsWith('sporty')))
})

test('odds that are too good to be true are left out', () => {
  const old = ['x', 'y'].map((id) => ticketMatch(id, [['home', 1.42]], 0.9))
  assert.deepEqual(buildTickets(old, [2]), [])
})

test('every bet knows when it has won', () => {
  const winners = (home: number, away: number) => (Object.keys(BETS) as Array<keyof typeof BETS>).filter((b) => betInfo(b).hasWon(home, away))
  assert.deepEqual(winners(0, 0), ['home_draw', 'draw_away', 'under_3.5', 'home_+1.5', 'away_+1.5'])
  assert.deepEqual(winners(2, 0), ['home', 'home_draw', 'home_away', 'over_1.5', 'under_3.5', 'home_scores', 'home_-1.5', 'home_+1.5'])
  assert.deepEqual(winners(1, 2), ['away', 'draw_away', 'home_away', 'over_1.5', 'over_2.5', 'under_3.5', 'home_scores', 'away_scores', 'both_score', 'home_+1.5', 'away_+1.5'])
})

test('KickoffAPI odds: a handicap line is always the home team\'s, and 3 bookmakers are needed', () => {
  const row = (betTypeId: number, odds: Record<string, string>) => ({ betTypeId, values: Object.entries(odds).map(([value, odd]) => ({ value, odd })) })
  const handicap = row(4, { 'Home -1.5': '2.60', 'Away -1.5': '1.42' })
  const doubleChance = row(12, { 'Home/Draw': '1.17', 'Home/Away': '1.21', 'Draw/Away': '2.21' })
  const rows = [handicap, handicap, handicap, doubleChance, doubleChance, doubleChance, row(5, { 'Over 1.5': '1.17', 'Under 1.5': '4.2' })]
  const found = Object.fromEntries(readBets(rows).map((b) => [b.bet, b]))
  assert.deepEqual(Object.keys(found).sort(), ['away_+1.5', 'draw_away', 'home_-1.5', 'home_away', 'home_draw'])
  assert.equal(found['away_+1.5'].odds, 1.42)
  assert.ok(Math.abs(found['home_-1.5'].fair + found['away_+1.5'].fair - 1) < 0.001)
  assert.ok(Math.abs(found.home_draw.fair + found.draw_away.fair + found.home_away.fair - 2) < 0.001)
})

test('one lost game loses the ticket, and a postponed game does not count', () => {
  const outcome = (...games: Array<'won' | 'lost' | 'void' | null>) => ticketOutcome(games.map((g) => ({ outcome: g })))
  assert.equal(outcome('won', 'won'), 'won')
  assert.equal(outcome('won', null), null)
  assert.equal(outcome('lost', null), 'lost')
  assert.equal(outcome('won', 'void'), 'won')
  assert.equal(outcome('void', 'void'), 'void')
})

const sportyAnswer = {
  data: {
    shareCode: '8AQ5M8',
    ticket: {
      selections: [
        { eventId: 'sr:match:72221538', marketId: '1', outcomeId: '1' },
        { eventId: 'sr:match:72221544', marketId: '18', specifier: 'total=1.5', outcomeId: '12' },
        { eventId: 'vf:match:1', marketId: '1', outcomeId: '1' },
      ],
    },
    outcomes: [
      { eventId: 'sr:match:72221538', homeTeamName: 'Coventry City', awayTeamName: 'Brentford', estimateStartTime: 2000, sport: { id: 'sr:sport:1' }, markets: [{ id: '1', desc: '1X2', outcomes: [{ id: '1', desc: 'Home', odds: '4.51' }] }] },
      { eventId: 'sr:match:72221544', homeTeamName: 'Fulham', awayTeamName: 'Arsenal', estimateStartTime: 1000, sport: { id: 'sr:sport:1' }, markets: [{ id: '18', specifier: 'total=1.5', desc: 'Over/Under', outcomes: [{ id: '12', desc: 'Over 1.5', odds: '1.29' }] }] },
    ],
  },
}

test('a SportyBet slip becomes an MSport slip with the same matches and bets', () => {
  const legs = readLegs('sportybet', sportyAnswer)
  assert.deepEqual(legs.map((l) => [l.teams, l.bet, l.odds]), [
    ['Coventry City vs Brentford', '1X2: Home', 4.51],
    ['Fulham vs Arsenal', 'Over/Under: Over 1.5', 1.29],
  ], 'virtual matches are left out')
  assert.deepEqual(selectionsFor('msport', legs)[1], { eventId: 'sr:match:72221544', marketId: 18, specifier: 'total=1.5', outcomeId: '12' })
  assert.deepEqual(selectionsFor('sportybet', legs)[0], { eventId: 'sr:match:72221538', marketId: '1', specifier: null, outcomeId: '1' })

  const event = { eventId: 'sr:match:72221538', homeTeam: 'Coventry', awayTeam: 'Brentford', startTime: 2000, sportId: 'sr:sport:1' }
  const made = readLegs('msport', { data: { bettableBetSlip: [{ event, market: { id: 1, specifiers: '', description: '1x2' }, outcome: { id: '1', description: 'Home', odds: '4.45' } }] } })
  assert.deepEqual(missingIn(legs, made, 'MSport').map((m) => [m.leg.teams, m.reason]), [['Fulham vs Arsenal', 'not at MSport']])
  assert.deepEqual(splitStarted(legs, 1500).open.map((l) => l.teams), ['Coventry City vs Brentford'])
  for (const nothing of [null, {}, { data: null }, { data: { bettableBetSlip: null } }]) {
    assert.deepEqual(readLegs('msport', nothing), [])
    assert.deepEqual(readLegs('sportybet', nothing), [])
  }
})

test('codes are found in links and messages', () => {
  assert.equal(readAnyCode(' b3bn5xy '), 'B3BN5XY')
  assert.equal(readAnyCode('https://www.sportybet.com/gh/?shareCode=8AQ5M8&c=gh'), '8AQ5M8')
  assert.equal(readAnyCode('Booking code: 1L7WX4G'), '1L7WX4G')
  assert.equal(readAnyCode('hello there'), null)
})

test('no bet of betPawa is used twice', () => {
  const pawa = PAWA_BETS.flatMap(([, market, outcomes]) => [market, ...Object.values(outcomes)])
  assert.equal(new Set(pawa).size, pawa.length)
  assert.equal(new Set(PAWA_BETS.map(([market]) => market)).size, PAWA_BETS.length)
})

test('the bookmark works on both sites, and only ever asks for booking codes', async () => {
  const address = convertBookmark('https://drawradar.vercel.app/convert')
  assert.ok(!/[\s"%#]/.test(address), 'Safari could change these')
  const legs = readLegs('sportybet', sportyAnswer)
  const visit = async (page: string) => {
    const asked: string[] = []
    const { host, hash } = new URL(page)
    const place = { host, hash, href: '' }
    // MSport refuses every slip with the Fulham match in it.
    class XMLHttpRequest {
      url = ''
      responseText = ''
      onload = () => {}
      open(method: string, url: string) { this.url = url; asked.push(`${method} ${url}`) }
      setRequestHeader() {}
      send(body?: string) {
        const isRefused = body?.includes('72221544')
        this.responseText = JSON.stringify(body ? { data: isRefused ? null : { shareCode: 'NEW1234' } } : { ...sportyAnswer, secret: 'no' })
        this.onload()
      }
    }
    new Function('location', 'XMLHttpRequest', address.slice('javascript:'.length))(place, XMLHttpRequest)
    for (let i = 0; i < 50 && !place.href; i++) await new Promise((done) => setTimeout(done, 2))
    const answer = place.href.split('#answer=')[1]
    return { asked, answer: answer ? JSON.parse(decodeURIComponent(answer)) : null }
  }

  const loaded = await visit(pageFor('sportybet', { c: 'gh', code: '8AQ5M8' }))
  assert.deepEqual(loaded.asked, ['GET /api/gh/orders/share/8AQ5M8'])
  assert.equal(readLegs('sportybet', loaded.answer.slip).length, 2)
  assert.ok(!('secret' in loaded.answer.slip))

  const made = await visit(pageFor('msport', { c: 'gh', selections: selectionsFor('msport', legs) }))
  assert.equal(made.answer.code, 'NEW1234', 'without the refused match')
  assert.ok(made.asked.every((a) => / \/api\/gh\/orders\/real-sports\/order\/share(\/NEW1234)?$/.test(a)), made.asked.join())

  const evil = await visit(pageFor('sportybet', { c: 'gh/orders/place?', code: '../../../pay' } as { c: string; code: string }))
  assert.deepEqual(evil.asked, ['GET /api/gh/orders/share/..%2F..%2F..%2Fpay'])
  assert.deepEqual((await visit('https://www.sportybet.com/gh/m/')).asked, [])
})

test('a 1xBet code is paired with matches by team names and time, and other bets are left out', () => {
  const Start = Math.floor(Date.now() / 1000) + 86_400
  const game = { SportId: 1, GameId: 5, Coef: 2.1, Start, Opp1Eng: 'Kashima Antlers', Opp2Eng: 'Gamba Osaka' }
  const known = [{ match: '123', home_team: 'Kashima Antlers', away_team: 'Gamba Osaka', kickoff: new Date(Start * 1000).toISOString() }]
  const found = readXbet({ Success: true, Value: { Events: [
    { ...game, Type: 3 },
    { ...game, Type: 9, Param: 2.5 },
    { ...game, Type: 731, Param: 1 },
    { ...game, Type: 1, MainGameId: 4 },
    { ...game, Type: 1, PeriodName: '1st half' },
  ] } }, known)!
  assert.deepEqual(found.legs.map((l) => [l.match, l.market, l.line, l.outcome]), [['123', '1', '', '3'], ['123', '18', 'total=2.5', '12']])
  assert.deepEqual(found.leftOut.map((l) => l.reason), Array(3).fill('this kind of bet cannot be converted yet'))
  assert.equal(readXbet({ Success: false }, known), null)
})

test('bets are the same after going to 1xBet and back', () => {
  const bet = (market: string, outcome: string, line = '') => ({ market, outcome, line })
  assert.deepEqual(xbetBet(bet('16', '1715', 'hcp=-1.5')), { part: 'match', type: 8, param: 1.5 })
  assert.deepEqual(xbetBet(bet('16', '1714', 'hcp=-1.5')), { part: 'match', type: 7, param: -1.5 })
  assert.deepEqual(xbetBet(bet('16', '1715', 'hcp=0')), { part: 'match', type: 8, param: 0 })
  const all = [
    bet('1', '2'), bet('10', '9'), bet('10', '10'), bet('10', '11'), bet('11', '4'), bet('11', '5'), bet('29', '74'), bet('29', '76'),
    bet('16', '1714', 'hcp=1.5'), bet('16', '1715', 'hcp=-1'), bet('18', '13', 'total=3.5'), bet('19', '12', 'total=0.5'), bet('20', '13', 'total=1.5'),
    bet('60', '1'), bet('63', '9'), bet('64', '4'), bet('66', '1715', 'hcp=-1'), bet('68', '12', 'total=1.5'), bet('75', '74'),
    bet('83', '3'), bet('90', '13', 'total=0.5'), bet('95', '76'), bet('162', '2'), bet('165', '1714', 'hcp=-1.5'),
    bet('166', '12', 'total=9.5'), bet('167', '13', 'total=4.5'), bet('177', '12', 'total=4.5'),
  ]
  for (const one of all) {
    const { part, type, param } = xbetBet(one)!
    const { market, outcome, line } = readBet(type, param, part)!
    assert.deepEqual({ market, outcome, line }, one)
  }
  for (const other of [bet('18', '12', 'total=2.25'), bet('16', '1714', 'hcp=-0.75'), bet('18', '12'), bet('1', '1', 'total=2.5'), bet('45', '274')]) assert.equal(xbetBet(other), null)
})

test('a match is found at 1xBet only if it is certain and real football', () => {
  const startTs = 1798902000
  const leg = {
    match: '1', market: '1', line: '', outcome: '1', isFootball: true, kickoff: startTs * 1000, teams: 'Arsenal FC vs Ipswich Town', bet: '', odds: null,
  }
  const game = { id: 7, mainGameId: 7, startTs, opponent1: { fullName: 'Arsenal' }, opponent2: { fullName: 'Ipswich Town' } }
  const women = { ...game, id: 8, mainGameId: 8, opponent1: { fullName: 'Arsenal (Women)' }, opponent2: { fullName: 'Ipswich Town (Women)' } }
  const search = (games: Array<typeof game>, id = 1) => [{ sport: { id }, games }]
  assert.equal(findXbetGame(leg, search([game, women])), 7)
  assert.equal(findXbetGame(leg, search([women])), null)
  assert.equal(findXbetGame(leg, search([game], 85)), null)
  assert.equal(findXbetGame(leg, search([{ ...game, startTs: startTs + 86_400 }])), null)
  assert.equal(findXbetGame(leg, search([{ ...game, mainGameId: 6 }])), null)
  assert.equal(findXbetGame(leg, search([game, { ...game, id: 9, mainGameId: 9 }])), null)
  assert.deepEqual(searchTexts(leg), ['Arsenal', 'Ipswich Town', 'Ipswich'])
})

test('the odds at 1xBet are those of the same line and part of the match, and not of a blocked bet', () => {
  const groups = (...events: Array<{ type: number; parameter?: number; cf: number; blocked?: boolean }>) => ({ eventGroups: [{ events: [events] }] })
  const markets = {
    ...groups({ type: 9, parameter: 1.5, cf: 1.1 }, { type: 9, parameter: 2.5, cf: 1.43 }, { type: 7, cf: 1.01 }, { type: 1, cf: 2, blocked: true }),
    subGamesForMainGame: [
      { id: 2, period: 1, ...groups({ type: 1, cf: 1.5 }) },
      { id: 3, gameTypeId: 2, ...groups({ type: 9, parameter: 9.5, cf: 1.8 }) },
      { id: 4, gameTypeId: 95, period: 1, ...groups({ type: 1, cf: 9 }) },
    ],
  }
  const price = (type: number, param: number, part: 'match' | '1st half' | 'corners' = 'match') => xbetPrice(markets, { part, type, param }, 1)
  assert.deepEqual(price(9, 2.5), { game: 1, odds: 1.43 })
  assert.deepEqual(price(7, 0), { game: 1, odds: 1.01 })
  assert.deepEqual(price(1, 0, '1st half'), { game: 2, odds: 1.5 })
  assert.deepEqual(price(9, 9.5, 'corners'), { game: 3, odds: 1.8 })
  assert.equal(price(1, 0), null)
  assert.equal(price(9, 3.5), null)
  assert.deepEqual([2, 3, 4, 5].map((id) => partIn(markets, id)), ['1st half', 'corners', undefined, undefined])
})

test('a 1xBet code with a half or corners is read only when it is known which it is', () => {
  const Start = Math.floor(Date.now() / 1000) + 86_400
  const game = { SportId: 1, GameId: 8, MainGameId: 5, Coef: 2, Start, Opp1Eng: 'Kashima Antlers', Opp2Eng: 'Gamba Osaka' }
  const known = [{ match: '123', home_team: 'Kashima Antlers', away_team: 'Gamba Osaka', kickoff: new Date(Start * 1000).toISOString() }]
  const answer = { Success: true, Value: { Events: [{ ...game, Type: 9, Param: 9.5 }] } }
  assert.deepEqual(readXbet(answer, known, new Map([[8, 'corners' as const]]))!.legs.map((l) => [l.market, l.line, l.outcome]), [['166', 'total=9.5', '12']])
  assert.equal(readXbet(answer, known)!.legs.length, 0)
})

test('the city that 1xBet adds to a club does not hide the match', () => {
  const startTs = 1798902000
  const leg = (teams: string) => ({
    match: '1', market: '1', line: '', outcome: '3', isFootball: true, kickoff: startTs * 1000, teams, bet: '', odds: null,
  })
  const search = (home: string, away: string) => [
    { sport: { id: 1 }, games: [{ id: 7, startTs, opponent1: { fullName: home }, opponent2: { fullName: away } }] },
  ]
  assert.equal(findXbetGame(leg('Al Nassr Club vs Al Hilal SFC'), search('Al Nassr', 'Al-Hilal Riyadh')), 7)
  assert.equal(findXbetGame(leg('Al Nassr Club vs Al Riyadh SC'), search('Al Nassr', 'Al-Riyadh')), 7)
  assert.equal(findXbetGame(leg('Al Nassr Club vs Al Riyadh SC'), search('Al Nassr', 'Al-Hilal Riyadh')), null)
})

test('one team and the same time find a match whose other team is spelt in another way', () => {
  const startTs = 1798902000
  const leg = { match: '1', market: '1', line: '', outcome: '1', isFootball: true, kickoff: startTs * 1000, teams: 'Foo Rangers vs Borussia Monchengladbach', bet: '', odds: null }
  const game = (id: number, home: string, away: string, at = startTs) => ({ id, startTs: at, opponent1: { fullName: home }, opponent2: { fullName: away } })
  const find = (...games: Array<ReturnType<typeof game>>) => findXbetGame(leg, [{ sport: { id: 1 }, games }], true)
  assert.equal(find(game(7, 'Foo Rangers', 'Gladbach')), 7)
  assert.equal(find(game(7, 'Foo Rangers', 'Gladbach', startTs + 3600)), null)
  assert.equal(find(game(7, 'Gladbach', 'Foo Rangers')), null)
  assert.equal(find(game(7, 'Foo Rangers (Women)', 'Gladbach (Women)')), null)
  assert.equal(find(game(7, 'Foo Rangers', 'Gladbach U19')), null)
  assert.equal(find(game(7, 'Foo Rangers', 'Gladbach'), game(8, 'Foo Rangers', 'Mainz')), null)
  assert.equal(find(game(7, 'Bar United', 'Gladbach')), null)
})

test('a mixed ticket beats wins only from SportyBet, and SportyBet still comes first within each kind', () => {
  const wins = ['s1', 's2'].map((id) => ({ ...ticketMatch(id, [['home', 1.42]], 1.03), onSportyBet: true }))
  const mix = [
    ticketMatch('a', [['home', 1.3]], 1.03),
    ticketMatch('b', [['home_draw', 1.25]], 1.03),
    ticketMatch('c', [['over_1.5', 1.25]], 1.03),
  ]
  const ids = (matches: TicketMatch[]) => buildTickets(matches, [2])[0].games.map((g) => g.id)
  const [ticket] = buildTickets([...wins, ...mix], [2])
  assert.equal(ticket.games.length, 3)
  assert.equal(new Set(ticket.games.map((g) => betInfo(g.bet).kind)).size, 3, 'not the two wins from SportyBet')
  assert.deepEqual(ids([...mix, ...mix.map((m) => ({ ...m, id: `sporty-${m.id}`, onSportyBet: true }))]), ['sporty-a', 'sporty-b', 'sporty-c'])
  assert.deepEqual(ids(wins), ['s1', 's2'])
})

test('Bet9ja bets are Sportradar bets, both ways', () => {
  const both = (market: string, line: string, outcome: string, sid: string) => {
    assert.equal(bet9jaBet({ market, line, outcome })?.sid, sid)
    const read = readSid(sid)!
    assert.deepEqual([read.market, read.line, read.outcome], [market, line, outcome], sid)
  }
  both('1', '', '2', 'S_1X2_X')
  both('10', '', '9', 'S_DC_1X')
  both('29', '', '74', 'S_GGNG_Y')
  both('18', 'total=1.5', '12', 'S_OU@1.5_O')
  both('68', 'total=0.5', '13', 'S_OU1T@0.5_U')
  both('90', 'total=2.5', '12', 'S_OU2T@2.5_O')
  both('14', 'hcp=1:0', '1711', 'S_1X2HND@1_1H')
  both('14', 'hcp=0:2', '1713', 'S_1X2HND@-2_2H')
  both('65', 'hcp=0:1', '1712', 'S_1X2HNDHT@-1_X')
  both('16', 'hcp=-0.5', '1715', 'S_AH@-0.5_2')
  both('19', 'total=1.5', '13', 'S_HAOU@1.5_UH')
  both('70', 'total=0.5', '12', 'S_HA1HOU@0.5_AO')
  both('166', 'total=9.5', '12', 'S_OUCORNERS@9.5_O')
  both('168', 'total=4.5', '13', 'S_CORNERSAWAYOU@4.5_ACU')
  both('173', '', '1', 'S_TEAMCORNER1T_1')
  assert.equal(readSid('S_AH@-0.5_2')!.bet, 'Asian Handicap: Away +0.5')
  assert.equal(bet9jaBet({ market: '18', line: 'total=2.25', outcome: '12' }), null)
  assert.equal(bet9jaBet({ market: '26', line: '', outcome: '70' }), null)
  assert.equal(readSid('S_AH@0.25_1'), null)
  assert.equal(readSid('S_1X21_11'), null, '1UP is not the plain result')
  assert.deepEqual(bet9jaBet({ market: '18', line: 'total=1.5', outcome: '12' }), {
    sid: 'S_OU@1.5_O', market: 'Over/Under', sign: 'Over ', hnd: '1.5',
  })
})

test('a Bet9ja code is read and matched by team names and time', () => {
  const game = (E_NAME: string, E_ID: number) => ({ E_ID, E_NAME, V: '1.12', STARTDATEUTC: '2099-01-01T15:00:00Z', SPORT_ID: 1 })
  const answer = { R: 'OK', D: { O: { '887404657$S_DC_1X': game('Swansea - Charlton', 887404657), '5$S_1X21_11': game('Foo - Bar', 5) } } }
  const matches = [{ match: '42', home_team: 'Swansea City', away_team: 'Charlton Athletic', kickoff: '2099-01-01T15:00:00Z' }]
  const { legs, leftOut } = readBet9ja(answer, matches)!
  assert.deepEqual(legs.map((l) => [l.match, l.market, l.outcome, l.teams, l.odds]), [['42', '10', '9', 'Swansea vs Charlton', 1.12]])
  assert.equal(leftOut[0].reason, 'this kind of bet cannot be converted yet')
  assert.equal(readBet9ja({ R: 'FAIL' }, matches), null)
})

test('a Bet9ja match is found in its search, and a slip is written for it', () => {
  const leg = {
    match: '1', market: '1', line: '', outcome: '1', isFootball: true, kickoff: Date.parse('2099-01-02T13:00:00Z'),
    teams: 'Rayo Vallecano vs Atletico Madrid', bet: '', odds: null,
  }
  const search = { D: { S: { '1': { E: [{ ID: 881825606, DS: 'Rayo Vallecano - Atl. Madrid', STARTDATEUTC: '2099-01-02T13:00:00Z' }] } } } }
  assert.equal(findBet9jaGame(leg, [search]), 881825606)
  assert.equal(findBet9jaGame(leg, [{ D: {} }]), null)

  const event = { ID: 881825606, C: '1502', DS: 'Rayo Vallecano - Atl. Madrid', GN: 'LaLiga', SG: 'Spain', O: { S_1X2_1: '4.8', 'S_AH@-1_1': '1' } }
  const bet = bet9jaBet(leg)!
  assert.equal(bet9jaPrice({ D: event }, bet), '4.8')
  assert.equal(bet9jaPrice({ D: event }, bet9jaBet({ market: '16', line: 'hcp=-1', outcome: '1714' })!), null, 'odds of 1 are closed')

  const pick: Bet9jaPick = { event, bet, odds: '4.8' }
  const slip = bet9jaSlip([pick])
  assert.equal(slip.EVS['881825606$S_1X2_1'].eventName, 'Rayo Vallecano v Atl. Madrid')
  assert.deepEqual(slip.BETS[0].ODDS, { '881825606$S_1X2_1': '4.8' })
  assert.equal(inBet9jaCode({ D: { O: { '881825606$S_1X2_1': {} as never } } }, [pick]).size, 1)
  assert.equal(inBet9jaCode({}, [pick]).size, 0)
})
