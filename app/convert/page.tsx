import type { Metadata } from 'next'
import { headers } from 'next/headers'
import Footer from '../components/Footer'
import Header from '../components/Header'
import Converter from './Converter'
import { sportyBetFor } from '@/lib/booking'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Convert a code — DrawRadar' }

export default async function ConvertPage() {
  const visitor = await headers()
  return (
    <div className="min-h-screen" style={{ background: 'var(--radar-bg)' }}>
      <Header />
      <main className="max-w-3xl mx-auto px-4 py-8 sm:py-10">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2 tracking-tight">Convert a code</h1>
        <p className="text-sm mb-6" style={{ color: '#a8b3c2' }}>
          Turn a booking code of one bookmaker into a code for another. The games and bets stay the same. The odds are
          the ones of the new bookmaker.
        </p>
        <Converter
          country={sportyBetFor(visitor.get('x-vercel-ip-country'))}
          isPhone={/android|iphone|ipod|ipad/i.test(visitor.get('user-agent') ?? '')}
        />
      </main>
      <Footer />
    </div>
  )
}
