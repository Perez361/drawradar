import type { Metadata } from 'next'
import { headers } from 'next/headers'
import Header from '../components/Header'
import MatchChecker from './MatchChecker'
import MyMatches from './MyMatches'
import SignIn from './SignIn'
import { isOwner } from '@/lib/auth'
import { COUNTRIES } from '@/lib/bet-codes'
import { utcDate } from '@/lib/dates'
import { getCurrentModel, getDay } from '@/lib/queries'
import { STARTING_MODEL } from '@/lib/leagues'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Check a match — DrawRadar' }

async function load() {
  try {
    const [model, day] = await Promise.all([getCurrentModel(), getDay(utcDate())])
    return { model, todaysChances: day.picks.map((p) => p.draw_chance) }
  } catch (error) {
    // The page only needs the database to compare with today's picks, so it can work without it.
    console.error('[check]', error)
    return { model: STARTING_MODEL, todaysChances: [] }
  }
}

export default async function CheckPage() {
  const [{ model, todaysChances }, owner] = await Promise.all([load(), isOwner()])
  // Vercel adds the visitor's country to every request.
  const country = (await headers()).get('x-vercel-ip-country')?.toLowerCase() ?? ''
  return (
    <div className="min-h-screen" style={{ background: 'var(--radar-bg)' }}>
      <Header />
      <main className="max-w-3xl mx-auto px-4 py-8 sm:py-10">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2 tracking-tight">Check a match</h1>
        <p className="text-sm mb-6" style={{ color: '#a8b3c2' }}>
          For matches we do not cover. Paste or type the odds your bookmaker shows, and we work out the draw chance the
          same way as for our own picks. It works for any league in the world.
        </p>
        <MatchChecker
          intercept={model.intercept}
          slope={model.slope}
          todaysChances={todaysChances}
          owner={owner ? {
            today: utcDate(),
            booking: {
              isReady: Boolean(process.env.BET_CODES_API_KEY),
              countries: Object.entries(COUNTRIES).map(([code, { name }]) => ({ code, name })),
              country: country in COUNTRIES ? country : '',
            },
          } : null}
        />
        {owner ? <MyMatches /> : <SignIn />}
        <p className="text-sm" style={{ color: 'var(--radar-muted)' }}>
          An average match is a draw about 26% of the time, and even strong picks miss about two times out of three.
          Matches you check here do not count in the track record of our own picks.
        </p>
      </main>
    </div>
  )
}
