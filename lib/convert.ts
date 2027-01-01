// Converts booking codes from one bookmaker to another. This file only reads and writes the slips. It has no
// network code, so it can be tested on its own.
//
// Our server asks all five, see app/api and lib/betpawa.ts. If SportyBet or MSport does not answer it, our
// Chrome add-on or the bookmark asks them instead, on the visitor's own device.

export const BOOKMAKERS = { sportybet: 'SportyBet', msport: 'MSport', bet9ja: 'Bet9ja', betpawa: 'betPawa', '1xbet': '1xBet' } as const
export type Bookmaker = keyof typeof BOOKMAKERS
/** The two that the visitor's browser can also ask. */
export type BrowserBookmaker = Extract<Bookmaker, 'sportybet' | 'msport'>
export const isBrowserBookmaker = (at: Bookmaker): at is BrowserBookmaker => at === 'sportybet' || at === 'msport'

export const MAX_GAMES = 50

/** One game of a slip. The numbers are Sportradar's. */
export interface Leg {
  match: string
  /** For example "1" for the result, with outcome "2" for the draw. */
  market: string
  /** For example "total=2.5". Empty for most bets. */
  line: string
  outcome: string
  isFootball: boolean
  kickoff: number
  teams: string
  bet: string
  odds: number | null
}

export interface LeftOut {
  leg: Leg
  reason: string
}

/** Checks games that came from the visitor's browser, because those can be anything. */
export const areLegs = (legs: unknown): legs is Leg[] =>
  Array.isArray(legs) &&
  legs.length > 0 &&
  legs.length <= MAX_GAMES &&
  legs.every(
    (l) =>
      l &&
      [l.match, l.market, l.line, l.outcome].every((part) => typeof part === 'string' && part.length < 60) &&
      typeof l.teams === 'string' &&
      l.teams.length < 200 &&
      Number.isFinite(l.kickoff) &&
      Math.abs(l.kickoff) < 8e15,
  )

export const keyOf = ({ match, market, line, outcome }: Leg) => [match, market, line, outcome].join('|')

export const totalOf = (legs: Leg[]) =>
  legs.every((l) => l.odds) ? legs.reduce((total, l) => total * l.odds!, 1) : null

/** Finds the code in what someone typed or pasted. Their codes have 5 to 10 letters and digits. */
export function readAnyCode(text: string): string | null {
  const code = text.match(/shareCode=(\w+)/i)?.[1] ?? text.match(/\bcode\W+([a-z0-9]{5,10})\b/i)?.[1] ?? text.trim()
  return /^[a-z0-9]{5,10}$/i.test(code) ? code.toUpperCase() : null
}

// ─── What SportyBet and MSport answer ─────────────────────────────────────────

interface SportyBetAnswer {
  data?: {
    shareCode?: string
    ticket?: { selections?: Array<{ eventId: string; marketId: string; specifier?: string | null; outcomeId: string }> }
    outcomes?: Array<{
      eventId: string
      homeTeamName: string
      awayTeamName: string
      estimateStartTime: number
      sport?: { id: string }
      markets?: Array<{ id: string; specifier?: string; desc: string; outcomes?: Array<{ id: string; desc: string; odds: string }> }>
    }>
  } | null
}

interface MSportAnswer {
  data?: {
    shareCode?: string
    bettableBetSlip?: Array<{
      event: { eventId: string; homeTeam: string; awayTeam: string; startTime: number; sportId?: string }
      market?: { id: number; specifiers?: string; description: string }
      outcome?: { id: string; description: string; odds: string }
    }> | null
  } | null
}

const PREFIX = 'sr:match:'
const FOOTBALL = 'sr:sport:1'
/** Only real matches have such a number. Virtual ones and bets on a whole season do not. */
const isMatch = (eventId: string) => /^sr:match:\d+$/.test(eventId)

/** The games of a code. Empty when the code is wrong or expired. */
export function readLegs(at: BrowserBookmaker, answer: unknown): Leg[] {
  if (at === 'msport') {
    const slip = (answer as MSportAnswer | null)?.data?.bettableBetSlip ?? []
    return slip.flatMap(({ event, market, outcome }) =>
      market && outcome && isMatch(event.eventId)
        ? [{
            match: event.eventId.slice(PREFIX.length),
            market: String(market.id),
            line: market.specifiers ?? '',
            outcome: outcome.id,
            isFootball: (event.sportId ?? FOOTBALL) === FOOTBALL,
            kickoff: event.startTime,
            teams: `${event.homeTeam} vs ${event.awayTeam}`,
            bet: `${market.description}: ${outcome.description}`,
            odds: Number(outcome.odds) || null,
          }]
        : [],
    )
  }
  const data = (answer as SportyBetAnswer | null)?.data
  return (data?.ticket?.selections ?? []).flatMap(({ eventId, marketId, specifier, outcomeId }) => {
    const line = specifier ?? ''
    const events = data?.outcomes?.filter((o) => o.eventId === eventId) ?? []
    const isMarket = (m: { id: string; specifier?: string }) => m.id === marketId && (m.specifier ?? '') === line
    // A match can be in a slip twice, with two bets.
    const event = events.find((e) => e.markets?.some(isMarket)) ?? events[0]
    if (!event || !isMatch(eventId)) return []
    const market = event.markets?.find(isMarket)
    const outcome = market?.outcomes?.find((o) => o.id === outcomeId)
    return [{
      match: eventId.slice(PREFIX.length),
      market: marketId,
      line,
      outcome: outcomeId,
      isFootball: (event.sport?.id ?? FOOTBALL) === FOOTBALL,
      kickoff: event.estimateStartTime,
      teams: `${event.homeTeamName} vs ${event.awayTeamName}`,
      bet: market && outcome ? `${market.desc}: ${outcome.desc}` : 'Bet',
      odds: Number(outcome?.odds) || null,
    }]
  })
}

/** The games as a bookmaker wants them when it has to make a code. */
export const selectionsFor = (at: BrowserBookmaker, legs: Leg[]) =>
  legs.map((l) =>
    at === 'msport'
      ? { eventId: PREFIX + l.match, marketId: Number(l.market), specifier: l.line, outcomeId: l.outcome }
      : { eventId: PREFIX + l.match, marketId: l.market, specifier: l.line || null, outcomeId: l.outcome },
  )

/** Games that have not started. The others cannot be bet on any more. */
export function splitStarted(legs: Leg[], now = Date.now()): { open: Leg[]; leftOut: LeftOut[] } {
  return {
    open: legs.filter((l) => l.kickoff > now),
    leftOut: legs.filter((l) => l.kickoff <= now).map((leg) => ({ leg, reason: 'already started' })),
  }
}

/** Compares the new code with what we asked for, because a bookmaker can leave out a game without saying so. */
export function missingIn(wanted: Leg[], made: Leg[], name: string): LeftOut[] {
  const found = new Set(made.map(keyOf))
  return wanted.filter((l) => !found.has(keyOf(l))).map((leg) => ({ leg, reason: `not at ${name}` }))
}

// ─── The bookmark ─────────────────────────────────────────────────────────────

const PATHS = { sportybet: '/orders/share', msport: '/orders/real-sports/order/share' }

/** What the bookmark or the add-on has to ask: the games of a code, or a code for these games. */
export type Question = { c: string; code: string } | { c: string; selections: ReturnType<typeof selectionsFor> }

export const MSPORT_COUNTRIES = ['gh', 'ke', 'ng', 'ug', 'zm']
export const countryAt = (at: BrowserBookmaker, country: string) =>
  at === 'msport' && !MSPORT_COUNTRIES.includes(country) ? 'gh' : country

/** The page of the bookmaker where the visitor taps the bookmark. */
export function pageFor(at: BrowserBookmaker, question: Question): string {
  const page = at === 'msport' ? `https://www.msport.com/${question.c}/` : `https://www.sportybet.com/${question.c}/m/`
  return `${page}#drawradar=${encodeURIComponent(JSON.stringify(question))}`
}

/** Everything in the answers that readLegs needs. The rest would make the address far too long. */
const NEEDED = [
  'code', 'slip', 'data', 'ticket', 'selections', 'eventId', 'marketId', 'specifier', 'outcomeId', 'outcomes', 'homeTeamName',
  'awayTeamName', 'estimateStartTime', 'sport', 'id', 'markets', 'desc', 'odds', 'bettableBetSlip', 'event', 'homeTeam', 'awayTeam',
  'startTime', 'sportId', 'market', 'specifiers', 'description', 'outcome',
]

/**
 * The address of the bookmark. It is a small program that Safari runs on the bookmaker's page: it asks for the
 * games of a code, or makes a code, and brings the answer to /convert. It can only use the page for booking codes,
 * whatever is in the address, so nobody can make it bet or read an account.
 *
 * SportyBet's phone page replaces fetch with its own, which changes the address. So this uses XMLHttpRequest.
 * If one bet is missing, MSport refuses the whole slip. Then this tries both halves, and so on.
 * It has no spaces, double quotes, % or #, which Safari could change when it saves the bookmark.
 */
export const convertBookmark = (convertPage: string) =>
  `javascript:(ask=>{if(!ask){location.href='${convertPage}';return}` +
  `var/**/url=['/api/',ask.c.slice(0,2).replace(/[^a-z]/g,''),location.host.includes('msport')?'${PATHS.msport}':'${PATHS.sportybet}'].join('');` +
  `var/**/call=(path,body)=>new/**/Promise((done,fail)=>{var/**/x=new/**/XMLHttpRequest();x.open(body?'POST':'GET',path);x.setRequestHeader('content-type','application/json');x.onload=()=>done(x.responseText);x.onerror=fail;x.send(body)}).then(text=>JSON.parse(text));` +
  `var/**/load=code=>call([url,encodeURIComponent(code)].join('/')).then(slip=>({code,slip}));` +
  `var/**/send=list=>call(url,JSON.stringify({selections:list})).then(r=>r.data&&r.data.shareCode);` +
  `var/**/good=list=>send(list).then(code=>code?list:list.length<2?[]:Promise.all([good(list.slice(0,list.length>>1)),good(list.slice(list.length>>1))]).then(parts=>parts[0].concat(parts[1])));` +
  `(ask.code?load(ask.code):good(ask.selections.slice(0,${MAX_GAMES})).then(list=>list.length?send(list).then(load):({})))` +
  `.catch(()=>({slip:'refused'})).then(answer=>{location.href=['${convertPage}',encodeURIComponent(JSON.stringify(answer,['${NEEDED.join("','")}']))].join(String.fromCharCode(35).concat('answer='))})` +
  `})(location.hash.includes('drawradar=')&&JSON.parse(decodeURIComponent(location.hash.split('drawradar=')[1])))`

/** What the bookmark brought along: the code, and the slip as the bookmaker answered. */
export interface Brought {
  code?: string
  /** Or "refused" if there was no proper answer, which happens after too many requests in a short time. */
  slip?: unknown
}
