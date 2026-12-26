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
//
// To add a league, add one line (leave out shift and weight). The keys are listed at
// https://the-odds-api.com/sports-odds-data/sports-apis.html and the ids at
// https://sports.bzzoiro.com/leagues/.
//
// Cups may not come from The Odds API, because its final score can include extra time. The other two
// give the score after 90 minutes, which is when a draw counts.

import type { DrawModel } from './draw-model'

export interface League {
  name: string
  country: string
  flag: string
  /** The league's id at Bzzoiro Sports Data, if it comes from there. */
  bsdId?: number
  usualDraw?: number
  shift?: number
  weight?: number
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
  soccer_argentina_primera_division: { name: 'Liga Profesional', country: 'Argentina', flag: '🇦🇷', usualDraw: 0.294, shift: 0.002, weight: 900 },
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
  morocco_botola_pro: { name: 'Botola Pro', country: 'Morocco', flag: '🇲🇦', bsdId: 53 },
  tunisia_ligue_1: { name: 'Ligue 1', country: 'Tunisia', flag: '🇹🇳', bsdId: 47 },
  nigeria_npfl: { name: 'NPFL', country: 'Nigeria', flag: '🇳🇬', bsdId: 28 },
  angola_girabola: { name: 'Girabola', country: 'Angola', flag: '🇦🇴', bsdId: 98 },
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
// OddsPapi has about 2,000 leagues, so they are not listed one by one. In Africa we follow every
// league it has prices for, and elsewhere only the ones named here. The keys use its own names, which
// the daily job writes to the log.

interface Country {
  flag: string
  /** Follow only the leagues that match. */
  only?: RegExp
}

/** Nigeria and Angola are missing on purpose. Their leagues come from Bzzoiro. */
const COUNTRIES: Record<string, Country> = {
  Algeria: { flag: '🇩🇿' },
  Benin: { flag: '🇧🇯' },
  Botswana: { flag: '🇧🇼' },
  'Burkina Faso': { flag: '🇧🇫' },
  Burundi: { flag: '🇧🇮' },
  Cameroon: { flag: '🇨🇲' },
  Congo: { flag: '🇨🇬' },
  'DR Congo': { flag: '🇨🇩' },
  Egypt: { flag: '🇪🇬' },
  Eswatini: { flag: '🇸🇿' },
  Ethiopia: { flag: '🇪🇹' },
  Gabon: { flag: '🇬🇦' },
  Gambia: { flag: '🇬🇲' },
  Ghana: { flag: '🇬🇭' },
  Guinea: { flag: '🇬🇳' },
  'Ivory Coast': { flag: '🇨🇮' },
  Kenya: { flag: '🇰🇪' },
  Lesotho: { flag: '🇱🇸' },
  Liberia: { flag: '🇱🇷' },
  Libya: { flag: '🇱🇾' },
  Madagascar: { flag: '🇲🇬' },
  Malawi: { flag: '🇲🇼' },
  Mali: { flag: '🇲🇱' },
  Mauritania: { flag: '🇲🇷' },
  Mauritius: { flag: '🇲🇺' },
  // The first divisions of Morocco and Tunisia come from Bzzoiro, and so does the CAF Champions League.
  Morocco: { flag: '🇲🇦', only: /\bd?2\b|second/i },
  Tunisia: { flag: '🇹🇳', only: /\bd?2\b|second/i },
  Africa: { flag: '🌍', only: /^caf confederations? cup/i },
  Mozambique: { flag: '🇲🇿' },
  Namibia: { flag: '🇳🇦' },
  Rwanda: { flag: '🇷🇼' },
  Senegal: { flag: '🇸🇳' },
  'Sierra Leone': { flag: '🇸🇱' },
  'South Africa': { flag: '🇿🇦' },
  Sudan: { flag: '🇸🇩' },
  Tanzania: { flag: '🇹🇿' },
  Togo: { flag: '🇹🇬' },
  Uganda: { flag: '🇺🇬' },
  Zambia: { flag: '🇿🇲' },
  Zimbabwe: { flag: '🇿🇼' },
  // Outside Africa
  Argentina: { flag: '🇦🇷', only: /^(primera (b )?nacional|torneo federal a|copa argentina)/i },
  Bulgaria: { flag: '🇧🇬', only: /second|vtora|^2\./i },
  Ecuador: { flag: '🇪🇨', only: /(serie|pro) b\b/i },
  India: { flag: '🇮🇳', only: /^(i-league|indian football league)$/i },
  Indonesia: { flag: '🇮🇩', only: /liga 2|championship/i },
  Iraq: { flag: '🇮🇶', only: /stars league|premier league|super ?league/i },
  Japan: { flag: '🇯🇵', only: /^j\.? ?(league )?(division )?2/i },
  Mexico: { flag: '🇲🇽', only: /expansion/i },
  Panama: { flag: '🇵🇦' },
  Slovakia: { flag: '🇸🇰', only: /^2\. liga/i },
  'South Korea': { flag: '🇰🇷', only: /^k[ -]?(league )?[23]/i },
  Thailand: { flag: '🇹🇭', only: /^thai (premier )?league( 1)?$/i },
  Turkey: { flag: '🇹🇷', only: /^(tff )?2\. lig/i },
  Uruguay: { flag: '🇺🇾', only: /segunda|second/i },
}

/** What OddsPapi may call the same place. */
const ALSO_CALLED: Record<string, string> = {
  'Congo DR': 'DR Congo',
  'Congo Republic': 'Congo',
  "Cote d'Ivoire": 'Ivory Coast',
  'International Clubs': 'Africa',
  'Republic of Korea': 'South Korea',
  Turkiye: 'Turkey',
  'Turkiye Amateur': 'Turkey',
}

/** Youth, women's, reserve and friendly matches follow other patterns. */
const LEFT_OUT = /\b(u-?\d\d|under|youth|junior|wom[ae]n\w*|ladies|fem[ei]\w*|reserves?|friendl\w*|diski)\b/i

const withoutAccents = (text: string) => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')

/** The key of one of OddsPapi's leagues, such as "Ghana: Premier League", or null if we do not follow it. */
export function oddsPapiLeague(place: string, league: string): string | null {
  const plain = withoutAccents(place)
  const country = ALSO_CALLED[plain] ?? plain
  const name = withoutAccents(league)
  const followed = COUNTRIES[country]
  if (!followed || LEFT_OUT.test(name) || followed.only?.test(name) === false) return null
  return `${country}: ${league}`
}

export const isOddsPapiLeague = (key: string) => key.includes(': ')
/** Finds the same keys in the database. */
export const ODDSPAPI_KEYS = '%: %'

export function leagueOf(key: string): League {
  if (!isOddsPapiLeague(key)) return LEAGUES[key] ?? { name: key, country: '', flag: '⚽' }
  const [country] = key.split(': ', 1)
  return { name: key.slice(country.length + 2), country, flag: COUNTRIES[country]?.flag ?? '⚽' }
}
