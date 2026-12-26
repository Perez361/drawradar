// The leagues DrawRadar follows, by their key in The Odds API.
//
// usualDraw      The bookmakers' average fair chance of a draw in this league. When credits
//                are short, leagues with a higher number are looked up first.
// shift, weight  How the league's draws compared with its odds from 2005 to 2026. This is the
//                model's starting point, and new results keep adjusting it.
//
// To add a league, add one line with its key from
// https://the-odds-api.com/sports-odds-data/sports-apis.html (leave out shift and weight).
//
// Cups are left out on purpose. Their final score can include extra time, but a draw only
// counts after 90 minutes.

import type { DrawModel } from './draw-model'

export interface League {
  name: string
  country: string
  flag: string
  usualDraw: number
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

export function leagueOf(key: string): League {
  return LEAGUES[key] ?? { name: key, country: '', flag: '⚽', usualDraw: 0.25 }
}
