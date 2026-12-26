import type { Metadata } from 'next'
import Header from '../components/Header'
import MatchChecker from './MatchChecker'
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
  const { model, todaysChances } = await load()
  return (
    <div className="min-h-screen" style={{ background: 'var(--radar-bg)' }}>
      <Header />
      <main className="max-w-3xl mx-auto px-4 py-8 sm:py-10">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2 tracking-tight">Check a match</h1>
        <p className="text-sm mb-6" style={{ color: '#a8b3c2' }}>
          For matches we do not cover. Type the odds your bookmaker shows, and we work out the draw chance the same
          way as for our own picks. It works for any league in the world.
        </p>
        <MatchChecker intercept={model.intercept} slope={model.slope} todaysChances={todaysChances} />
      </main>
    </div>
  )
}
