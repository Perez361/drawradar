import type { Metadata } from 'next'
import { headers } from 'next/headers'
import Footer from '../components/Footer'
import Header from '../components/Header'
import type { CodeSettings } from './BookingCode'
import MatchChecker from './MatchChecker'
import MyMatches from './MyMatches'
import SignIn from './SignIn'
import { isOwner } from '@/lib/auth'
import { readCode, sportyBetFor } from '@/lib/booking'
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

/** `shared` is what public/sw.js received from the phone's share menu when it was not a picture. */
async function codeSettings(shared: string): Promise<CodeSettings> {
  const visitor = await headers()
  const device = visitor.get('user-agent') ?? ''
  const isLost = shared === 'again'
  const code = isLost ? null : readCode(shared)
  const linkOnly = 'This link does not say which games are in it. Open it here, then share the picture or a screenshot.'
  return {
    // Vercel adds the country to every request.
    country: sportyBetFor(visitor.get('x-vercel-ip-country')),
    phone: /android/i.test(device) ? 'android' : /iphone|ipod/i.test(device) ? 'iphone' : null,
    shared: code,
    message: isLost ? 'The picture did not arrive. Please share it once more.' : code ? linkOnly : '',
  }
}

export default async function CheckPage({ searchParams }: { searchParams: Promise<{ shared?: string | string[] }> }) {
  const { shared } = await searchParams
  const [{ model, todaysChances }, owner, codes] = await Promise.all([load(), isOwner(), codeSettings(String(shared ?? ''))])
  return (
    <div className="min-h-screen" style={{ background: 'var(--radar-bg)' }}>
      <Header />
      <main className="max-w-3xl mx-auto px-4 py-8 sm:py-10">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2 tracking-tight">Check a match</h1>
        <p className="text-sm mb-6" style={{ color: '#a8b3c2' }}>
          Open a SportyBet booking or type any matches, and we work out the draw chances the same way as for our own
          picks. It works for any league in the world.
        </p>
        <MatchChecker
          intercept={model.intercept}
          slope={model.slope}
          todaysChances={todaysChances}
          saveDate={owner ? utcDate() : null}
          codes={codes}
        />
        {owner ? <MyMatches /> : <SignIn />}
        <p className="text-sm" style={{ color: 'var(--radar-muted)' }}>
          An average match is a draw about 26% of the time, and even strong picks miss about two times out of three.
          Matches you check here do not count in the track record of our own picks.
        </p>
      </main>
      <Footer />
    </div>
  )
}
