import Link from 'next/link'

export default function Header() {
  return (
    <header
      className="border-b px-3 sm:px-4 md:px-6 py-4 flex flex-wrap items-center justify-between gap-x-2 gap-y-3 sm:gap-x-4"
      style={{ borderColor: 'var(--radar-border)', background: 'var(--radar-surface)' }}
    >
      <Link href="/" className="flex items-center gap-2 sm:gap-3 no-underline">
        <div className="relative w-8 h-8 flex-shrink-0">
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center radar-pulse relative z-10"
            style={{ background: 'rgba(0,255,135,0.15)', border: '1.5px solid var(--radar-green)' }}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <circle cx="7" cy="7" r="6" stroke="#00ff87" strokeWidth="1.5" />
              <circle cx="7" cy="7" r="3" stroke="#00ff87" strokeWidth="1" opacity="0.5" />
              <line x1="7" y1="7" x2="12" y2="4" stroke="#00ff87" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </div>
        </div>
        <div>
          <p className="text-base sm:text-lg font-bold tracking-tight" style={{ color: 'var(--radar-green)' }}>DrawRadar</p>
          <p className="text-xs hidden sm:block" style={{ color: 'var(--radar-muted)' }}>Draw Prediction Engine</p>
        </div>
      </Link>
      <nav className="flex items-center gap-3 sm:gap-4 md:gap-6 text-sm" style={{ color: 'var(--radar-muted)' }}>
        <Link href="/" className="hover:text-white transition-colors">Picks</Link>
        <Link href="/tickets" className="hover:text-white transition-colors">Tickets</Link>
        <Link href="/check" className="hover:text-white transition-colors">Check<span className="hidden sm:inline"> a match</span></Link>
        <Link href="/convert" className="hover:text-white transition-colors">Convert<span className="hidden sm:inline"> a code</span></Link>
        <Link href="/history" className="hover:text-white transition-colors"><span className="hidden sm:inline">Track </span><span className="capitalize sm:lowercase">record</span></Link>
        <Link href="/#how-it-works" className="hover:text-white transition-colors hidden md:inline">How it works</Link>
        <button
          className="hidden md:block px-4 py-1.5 rounded text-sm font-medium transition-all"
          style={{
            background: 'rgba(0,255,135,0.1)',
            color: 'var(--radar-green)',
            border: '1px solid rgba(0,255,135,0.25)',
          }}
        >
          VIP Access
        </button>
      </nav>
    </header>
  )
}
