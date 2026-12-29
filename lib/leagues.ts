// The leagues DrawRadar follows. Each league comes from exactly one source, so a match can
// never be counted twice:
//
//   The Odds API            keys that start with "soccer_"
//   Bzzoiro Sports Data     leagues with a bsdId, which The Odds API does not have
//   OddsPapi                keys such as "Ghana: Premier League", see the end of this file
//
// usualDraw      The bookmakers' average fair chance of a draw in this league. When Odds API
//                credits are short, leagues with a higher number are looked up first.
// shift, weight  How the league's draws compared with its odds from 2005 to 2026. This is the
//                model's starting point, and new results keep adjusting it.
// goals          Goals per match since 2024, where they are clearly fewer than usual. This decides
//                whether the correct score tip is 0-0 or 1-1.
//
// To add a league, add one line (leave out shift and weight). The keys are listed at
// https://the-odds-api.com/sports-odds-data/sports-apis.html and the ids at
// https://sports.bzzoiro.com/leagues/.
//
// Cups may not come from The Odds API, because its final score can include extra time. The other two
// give the score after 90 minutes, which is when a draw counts.

import type { DrawModel, PastResults } from './draw-model'

export interface League {
  name: string
  country: string
  flag: string
  /** The league's id at Bzzoiro Sports Data, if it comes from there. */
  bsdId?: number
  usualDraw?: number
  shift?: number
  weight?: number
  goals?: number
}

export const LEAGUES: Record<string, League> = {
  soccer_epl: { name: 'Premier League', country: 'England', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', usualDraw: 0.238, shift: 0.001, weight: 900 },
  soccer_efl_champ: { name: 'Championship', country: 'England', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', usualDraw: 0.271, shift: 0.001, weight: 900 },
  soccer_england_league1: { name: 'League One', country: 'England', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', usualDraw: 0.266, shift: -0.03, weight: 900 },
  soccer_england_league2: { name: 'League Two', country: 'England', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', usualDraw: 0.273, shift: -0.009, weight: 900 },
  soccer_spl: { name: 'Premiership', country: 'Scotland', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', usualDraw: 0.243, shift: -0.012, weight: 900 },
  soccer_league_of_ireland: { name: 'Premier Division', country: 'Ireland', flag: '🇮🇪', usualDraw: 0.26, shift: -0.035, weight: 730 },
  soccer_spain_la_liga: { name: 'La Liga', country: 'Spain', flag: '🇪🇸', usualDraw: 0.263, shift: -0.014, weight: 900 },
  soccer_spain_segunda_division: { name: 'Segunda División', country: 'Spain', flag: '🇪🇸', usualDraw: 0.293, shift: -0.004, weight: 900 },
  soccer_italy_serie_a: { name: 'Serie A', country: 'Italy', flag: '🇮🇹', usualDraw: 0.252, shift: 0.011, weight: 900 },
  soccer_italy_serie_b: { name: 'Serie B', country: 'Italy', flag: '🇮🇹', usualDraw: 0.289, shift: 0.053, weight: 900 },
  soccer_germany_bundesliga: { name: 'Bundesliga', country: 'Germany', flag: '🇩🇪', usualDraw: 0.234, shift: 0.042, weight: 900 },
  soccer_germany_bundesliga2: { name: '2. Bundesliga', country: 'Germany', flag: '🇩🇪', usualDraw: 0.256, shift: 0.031, weight: 900 },
  soccer_germany_liga3: { name: '3. Liga', country: 'Germany', flag: '🇩🇪', usualDraw: 0.262 },
  soccer_france_ligue_one: { name: 'Ligue 1', country: 'France', flag: '🇫🇷', usualDraw: 0.25, shift: 0.001, weight: 900 },
  soccer_france_ligue_two: { name: 'Ligue 2', country: 'France', flag: '🇫🇷', usualDraw: 0.287, shift: -0.003, weight: 900 },
  soccer_netherlands_eredivisie: { name: 'Eredivisie', country: 'Netherlands', flag: '🇳🇱', usualDraw: 0.225, shift: 0.032, weight: 900 },
  soccer_belgium_first_div: { name: 'Pro League', country: 'Belgium', flag: '🇧🇪', usualDraw: 0.247, shift: 0.011, weight: 900 },
  soccer_portugal_primeira_liga: { name: 'Primeira Liga', country: 'Portugal', flag: '🇵🇹', usualDraw: 0.249, shift: -0.001, weight: 900 },
  soccer_turkey_super_league: { name: 'Süper Lig', country: 'Turkey', flag: '🇹🇷', usualDraw: 0.252, shift: 0.009, weight: 900 },
  soccer_greece_super_league: { name: 'Super League', country: 'Greece', flag: '🇬🇷', usualDraw: 0.259, shift: -0.002, weight: 900 },
  soccer_austria_bundesliga: { name: 'Bundesliga', country: 'Austria', flag: '🇦🇹', usualDraw: 0.239, shift: 0.037, weight: 718 },
  soccer_switzerland_superleague: { name: 'Super League', country: 'Switzerland', flag: '🇨🇭', usualDraw: 0.248, shift: 0.029, weight: 725 },
  soccer_denmark_superliga: { name: 'Superliga', country: 'Denmark', flag: '🇩🇰', usualDraw: 0.257, shift: 0.015, weight: 804 },
  soccer_norway_eliteserien: { name: 'Eliteserien', country: 'Norway', flag: '🇳🇴', usualDraw: 0.239, shift: 0.01, weight: 866 },
  soccer_sweden_allsvenskan: { name: 'Allsvenskan', country: 'Sweden', flag: '🇸🇪', usualDraw: 0.251, shift: 0.011, weight: 879 },
  soccer_sweden_superettan: { name: 'Superettan', country: 'Sweden', flag: '🇸🇪', usualDraw: 0.262 },
  soccer_finland_veikkausliiga: { name: 'Veikkausliiga', country: 'Finland', flag: '🇫🇮', usualDraw: 0.259, shift: -0.024, weight: 747 },
  soccer_poland_ekstraklasa: { name: 'Ekstraklasa', country: 'Poland', flag: '🇵🇱', usualDraw: 0.27, shift: -0.011, weight: 900 },
  soccer_russia_premier_league: { name: 'Premier League', country: 'Russia', flag: '🇷🇺', usualDraw: 0.258, shift: -0.033, weight: 869 },
  soccer_argentina_primera_division: { name: 'Liga Profesional', country: 'Argentina', flag: '🇦🇷', usualDraw: 0.294, shift: 0.002, weight: 900, goals: 2.2 },
  soccer_brazil_campeonato: { name: 'Série A', country: 'Brazil', flag: '🇧🇷', usualDraw: 0.278, shift: -0.024, weight: 900 },
  soccer_brazil_serie_b: { name: 'Série B', country: 'Brazil', flag: '🇧🇷', usualDraw: 0.295 },
  soccer_chile_campeonato: { name: 'Primera División', country: 'Chile', flag: '🇨🇱', usualDraw: 0.262 },
  soccer_mexico_ligamx: { name: 'Liga MX', country: 'Mexico', flag: '🇲🇽', usualDraw: 0.268, shift: 0.012, weight: 900 },
  soccer_usa_mls: { name: 'MLS', country: 'USA', flag: '🇺🇸', usualDraw: 0.252, shift: 0.004, weight: 900 },
  soccer_japan_j_league: { name: 'J1 League', country: 'Japan', flag: '🇯🇵', usualDraw: 0.268, shift: -0.075, weight: 900 },
  soccer_korea_kleague1: { name: 'K League 1', country: 'South Korea', flag: '🇰🇷', usualDraw: 0.275 },
  soccer_china_superleague: { name: 'Super League', country: 'China', flag: '🇨🇳', usualDraw: 0.237, shift: 0.057, weight: 760 },
  soccer_australia_aleague: { name: 'A-League', country: 'Australia', flag: '🇦🇺', usualDraw: 0.245 },

  // From Bzzoiro Sports Data
  morocco_botola_pro: { name: 'Botola Pro', country: 'Morocco', flag: '🇲🇦', bsdId: 53, goals: 2.2 },
  tunisia_ligue_1: { name: 'Ligue 1', country: 'Tunisia', flag: '🇹🇳', bsdId: 47, goals: 1.9 },
  nigeria_npfl: { name: 'NPFL', country: 'Nigeria', flag: '🇳🇬', bsdId: 28, goals: 2.2 },
  angola_girabola: { name: 'Girabola', country: 'Angola', flag: '🇦🇴', bsdId: 98, goals: 2.05 },
  colombia_primera_a: { name: 'Primera A', country: 'Colombia', flag: '🇨🇴', bsdId: 80 },
  ecuador_serie_a: { name: 'Serie A', country: 'Ecuador', flag: '🇪🇨', bsdId: 112 },
  peru_liga_1: { name: 'Liga 1', country: 'Peru', flag: '🇵🇪', bsdId: 113 },
  saudi_pro_league: { name: 'Pro League', country: 'Saudi Arabia', flag: '🇸🇦', bsdId: 17 },
  usa_usl_championship: { name: 'USL Championship', country: 'USA', flag: '🇺🇸', bsdId: 57 },
  england_national_league: { name: 'National League', country: 'England', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', bsdId: 91 },
  scotland_championship: { name: 'Championship', country: 'Scotland', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', bsdId: 130 },
  italy_serie_c_a: { name: 'Serie C, Group A', country: 'Italy', flag: '🇮🇹', bsdId: 101 },
  italy_serie_c_b: { name: 'Serie C, Group B', country: 'Italy', flag: '🇮🇹', bsdId: 103 },
  italy_serie_c_c: { name: 'Serie C, Group C', country: 'Italy', flag: '🇮🇹', bsdId: 102 },
  portugal_liga_2: { name: 'Liga Portugal 2', country: 'Portugal', flag: '🇵🇹', bsdId: 88 },
  portugal_liga_3: { name: 'Liga 3', country: 'Portugal', flag: '🇵🇹', bsdId: 82 },
  portugal_campeonato: { name: 'Campeonato de Portugal', country: 'Portugal', flag: '🇵🇹', bsdId: 95 },
  france_ligue_3: { name: 'Ligue 3', country: 'France', flag: '🇫🇷', bsdId: 105 },
  belgium_challenger_pro: { name: 'Challenger Pro League', country: 'Belgium', flag: '🇧🇪', bsdId: 97 },
  netherlands_eerste_divisie: { name: 'Eerste Divisie', country: 'Netherlands', flag: '🇳🇱', bsdId: 108 },
  turkey_1_lig: { name: '1. Lig', country: 'Turkey', flag: '🇹🇷', bsdId: 107 },
  romania_superliga: { name: 'Superliga', country: 'Romania', flag: '🇷🇴', bsdId: 23 },
  bulgaria_parva_liga: { name: 'Parva Liga', country: 'Bulgaria', flag: '🇧🇬', bsdId: 22 },
  czech_first_league: { name: 'First League', country: 'Czechia', flag: '🇨🇿', bsdId: 99 },
  slovakia_nike_liga: { name: 'Niké liga', country: 'Slovakia', flag: '🇸🇰', bsdId: 109 },
  // Cups, also from Bzzoiro
  caf_champions_league: { name: 'CAF Champions League', country: 'Africa', flag: '🌍', bsdId: 29 },
  africa_cup_of_nations: { name: 'Africa Cup of Nations', country: 'Africa', flag: '🌍', bsdId: 30 },
}

/** What the model knows before it has seen any of our own results: 211,100 matches, 2005-2026. */
export const STARTING_MODEL: DrawModel = {
  intercept: -1.006307,
  slope: 1.261279,
  leagues: Object.fromEntries(
    Object.entries(LEAGUES).flatMap(([key, l]) =>
      l.shift !== undefined && l.weight !== undefined ? [[key, { shift: l.shift, weight: l.weight }]] : [],
    ),
  ),
}

// ─── Leagues from OddsPapi ────────────────────────────────────────────────────
//
// OddsPapi has about 2,000 leagues from all over the world, so they are not listed one by one. We
// follow every league that the other two sources do not have. The keys use OddsPapi's own names, as in
// "Ghana: Premier League".

/** Matches that follow other patterns, or that nobody really plays. */
const LEFT_OUT =
  /\b(u-?\d\d|under|youth|junior\w*|juvenil|wom[ae]n\w*|ladies|fem[ei]\w*|frauen\w*|reserves?|development|friendl\w*|diski|srl|simulated|virtual|cyber|e-?(soccer|sports))\b/i

/** What OddsPapi may call a place, and what we call it. */
const ALSO_CALLED: Record<string, string> = {
  'Congo DR': 'DR Congo',
  "Cote d'Ivoire": 'Ivory Coast',
  'Czech Republic': 'Czechia',
  'International Clubs': 'International',
  'Republic of Korea': 'South Korea',
  Turkiye: 'Turkey',
}

const withoutAccents = (text: string) => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')

/** The key of one of OddsPapi's leagues, or null if it is left out. */
export function oddsPapiLeague(place: string, league: string): string | null {
  // Lower leagues are often listed under names such as "Germany Amateur".
  const country = withoutAccents(place).replace(/ amateurs?$/i, '')
  return LEFT_OUT.test(withoutAccents(`${place} ${league}`)) ? null : `${ALSO_CALLED[country] ?? country}: ${league}`
}

export const isOddsPapiLeague = (key: string) => key.includes(': ')
/** Finds the same keys in the database. */
export const ODDSPAPI_KEYS = '%: %'

/** Countries that JavaScript's own list of country names writes differently, with their codes. */
const CODES: Record<string, string> = {
  'Bosnia and Herzegovina': 'BA',
  Congo: 'CG',
  'DR Congo': 'CD',
  'Hong Kong': 'HK',
  'Ivory Coast': 'CI',
  Macau: 'MO',
  Myanmar: 'MM',
  'Northern Ireland': 'GB',
  Palestine: 'PS',
  'Trinidad and Tobago': 'TT',
}

/** The flag of every country, by its English name. */
function allFlags(): Map<string, string> {
  const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
  const codes = letters.flatMap((first) => letters.map((second) => first + second))
  const flagOf = (code: string) => String.fromCodePoint(...[...code].map((letter) => 0x1f1a5 + letter.charCodeAt(0)))
  return new Map([
    // Some old codes still have a name, but no flag.
    ...codes
      .filter((code) => names.of(code) && new Intl.Locale(`und-${code}`).region === code)
      .map((code) => [withoutAccents(names.of(code)!), flagOf(code)] as const),
    ...Object.entries(CODES).map(([name, code]) => [name, flagOf(code)] as const),
    ...Object.values(LEAGUES).map((league) => [league.country, league.flag] as const),
    ['Wales', '🏴󠁧󠁢󠁷󠁬󠁳󠁿'],
    ['International', '🌍'],
  ])
}
const FLAGS = allFlags()

export function leagueOf(key: string): League {
  if (!isOddsPapiLeague(key)) return LEAGUES[key] ?? { name: key, country: '', flag: '⚽' }
  const [country] = key.split(': ', 1)
  return { name: key.slice(country.length + 2), country, flag: FLAGS.get(country) ?? '⚽' }
}

// ─── Draws ───────────────────────────────────────────────────────────────────

/**
 * How often matches of these leagues ended in a draw: draws, and matches. These are the newest 600 or so
 * results of each at the end of December 2026 (GOAL API). It differs a lot: 42% in Senegal, and 17% in
 * Cambodia. Bookmakers know most of that, but not all of it.
 */
const PAST_RESULTS: Record<string, [draws: number, matches: number]> = {
  'Algeria: Ligue 1': [182, 600],
  'Algeria: Ligue 2': [149, 600],
  angola_girabola: [181, 600],
  'Bahrain: Premier League': [166, 600],
  belgium_challenger_pro: [137, 600],
  bulgaria_parva_liga: [159, 595],
  'Cambodia: Cambodian Premier League': [104, 600],
  'Cameroon: Elite One': [161, 600],
  colombia_primera_a: [172, 597],
  'Congo: Ligue 1': [164, 599],
  czech_first_league: [137, 596],
  ecuador_serie_a: [157, 600],
  'Egypt: 2. Division A': [205, 600],
  'Egypt: Premier League': [207, 600],
  england_national_league: [120, 594],
  'Ethiopia: Premier League': [229, 600],
  france_ligue_3: [183, 600],
  'Gambia: Division One': [233, 600],
  'Ghana: Premier League': [145, 600],
  'Indonesia: Super League': [144, 600],
  'Iran: Azadegan League': [232, 600],
  'Iran: Pro League': [215, 600],
  'Iraq: Stars League': [179, 600],
  'Israel: Liga Alef': [154, 596],
  'Israel: Premier League': [151, 595],
  'Ivory Coast: Ligue 1': [176, 600],
  'Jamaica: Premier League': [159, 594],
  'Jordan: Jordan League': [146, 600],
  'Malaysia: Super League': [118, 598],
  'Mali: Ligue 1': [184, 600],
  'Mauritania: Super D1': [197, 600],
  'Morocco: Botola Pro D2': [229, 600],
  morocco_botola_pro: [189, 600],
  netherlands_eerste_divisie: [119, 598],
  nigeria_npfl: [155, 600],
  'Northern Ireland: Championship': [137, 600],
  'Northern Ireland: Premiership': [113, 594],
  'Oman: Omani League': [134, 598],
  peru_liga_1: [147, 596],
  portugal_campeonato: [179, 595],
  portugal_liga_2: [160, 598],
  portugal_liga_3: [180, 600],
  romania_superliga: [157, 596],
  'Rwanda: Premier League': [177, 600],
  'Saudi Arabia: Division 1': [158, 596],
  saudi_pro_league: [136, 600],
  scotland_championship: [162, 599],
  'Senegal: Ligue 1': [252, 600],
  slovakia_nike_liga: [150, 599],
  soccer_australia_aleague: [156, 594],
  soccer_brazil_serie_b: [172, 600],
  soccer_chile_campeonato: [129, 599],
  soccer_germany_liga3: [132, 600],
  soccer_korea_kleague1: [165, 598],
  soccer_sweden_superettan: [164, 598],
  'Tanzania: Premier League': [157, 600],
  'Thailand: Thai League 1': [163, 600],
  'Thailand: Thai League 2': [171, 599],
  'Trinidad and Tobago: TT Premier League': [82, 513],
  tunisia_ligue_1: [177, 600],
  turkey_1_lig: [148, 598],
  'Uganda: Premier League': [168, 600],
  'United Arab Emirates: Arabian Gulf League': [146, 597],
  'United Arab Emirates: First Division': [139, 600],
  usa_usl_championship: [159, 586],
  'Zambia: Super League': [195, 600],
}

/** The same for leagues of OddsPapi that we have not seen yet, so we do not know their exact names. */
const PAST_RESULTS_BY_NAME = [
  { country: 'Argentina', name: /primera nacional|segunda|second division|nacional b/i, draws: 187, matches: 600 },
  { country: 'Benin', name: /ligue 1|premier|championnat/i, draws: 199, matches: 600 },
  { country: 'Botswana', name: /premier/i, draws: 166, matches: 597 },
  { country: 'Burkina Faso', name: /ligue 1|premi|1(e|è)re|fasofoot/i, draws: 197, matches: 600 },
  { country: 'Cameroon', name: /elite two|elite 2/i, draws: 145, matches: 599 },
  { country: 'DR Congo', name: /ligue 1|linafoot|super ?ligue|super league/i, draws: 198, matches: 582 },
  { country: 'Guinea', name: /ligue 1/i, draws: 171, matches: 600 },
  { country: 'Kenya', name: /premier/i, draws: 207, matches: 600 },
  { country: 'Kenya', name: /super league/i, draws: 152, matches: 595 },
  { country: 'Libya', name: /premier/i, draws: 174, matches: 600 },
  { country: 'Malawi', name: /super league|premier/i, draws: 176, matches: 599 },
  { country: 'South Africa', name: /1st division|first division|national first|championship/i, draws: 178, matches: 600 },
  { country: 'Sudan', name: /premier/i, draws: 192, matches: 599 },
  { country: 'Tunisia', name: /ligue 2/i, draws: 172, matches: 600 },
  { country: 'Zimbabwe', name: /premier/i, draws: 222, matches: 600 },
]

/** A cup of the same country, or something else that is not the league itself. */
const NOT_THE_LEAGUE = /cup|coupe|copa|play-?off|relegation|qualif/i

/** What is known about these leagues, by their keys. */
export function pastResults(leagues: Iterable<string>): Record<string, PastResults> {
  const known: Record<string, PastResults> = {}
  for (const key of new Set(leagues)) {
    if (key in PAST_RESULTS) {
      const [draws, matches] = PAST_RESULTS[key]
      known[key] = { draws, matches }
    } else if (isOddsPapiLeague(key)) {
      const { country, name } = leagueOf(key)
      const found = PAST_RESULTS_BY_NAME.find((l) => l.country === country && l.name.test(name))
      if (found && !NOT_THE_LEAGUE.test(name)) known[key] = { draws: found.draws, matches: found.matches }
    }
  }
  return known
}

// ─── Goals ────────────────────────────────────────────────────────────────────

/** Goals per match in most leagues. */
const USUAL_GOALS = 2.6

/** Countries where few are scored, from about 600 results per league since 2024. For OddsPapi's leagues. */
const FEW_GOALS: Record<string, number> = {
  Algeria: 2.1,
  Angola: 2.05,
  Argentina: 2,
  Benin: 1.9,
  'Burkina Faso': 1.9,
  Congo: 2.1,
  'DR Congo': 2,
  Egypt: 2.1,
  Ethiopia: 1.8,
  Gambia: 1.9,
  Ghana: 2,
  Iran: 1.85,
  'Ivory Coast': 2.1,
  Kenya: 2.1,
  Malawi: 1.95,
  Mali: 2.05,
  Morocco: 2.05,
  Nigeria: 2.15,
  Rwanda: 2.1,
  Senegal: 1.65,
  Tunisia: 2.05,
  Zambia: 1.9,
  Zimbabwe: 1.8,
}

/**
 * How many goals a league usually has. `matches` says how sure we are: about a league we know nothing
 * about, 15 results of our own say just as much.
 */
export function usualGoals(key: string): { goals: number; matches: number } {
  const known = isOddsPapiLeague(key) ? FEW_GOALS[leagueOf(key).country] : (leagueOf(key).goals ?? USUAL_GOALS)
  return known ? { goals: known, matches: 150 } : { goals: USUAL_GOALS, matches: 15 }
}
