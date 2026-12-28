'use client'

import { useState } from 'react'
import { bookmarkFor } from '@/lib/booking'

/** How to make the bookmark that brings the games from SportyBet's page. An iPhone has no add-ons for this. */
export default function IphoneBookmark() {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(bookmarkFor(`${location.origin}/check`))
    setCopied(true)
  }
  return (
    <details className="text-sm mt-3" style={{ color: 'var(--radar-muted)' }}>
      <summary className="cursor-pointer" style={{ color: 'var(--radar-text)' }}>Faster: no screenshots, with a bookmark in Safari</summary>
      <p className="mt-3">Make it once:</p>
      <ol className="list-decimal pl-5 mt-2 space-y-2">
        <li>
          <button
            type="button"
            onClick={copy}
            className="px-3 py-1.5 rounded font-medium"
            style={{ background: 'rgba(0,255,135,0.1)', color: '#00ff87', border: '1px solid rgba(0,255,135,0.3)' }}
          >
            {copied ? 'Copied ✓' : 'Tap here to copy it'}
          </button>
        </li>
        <li>Tap Share in Safari.</li>
        <li>Tap Add to Favorites, then Save.</li>
        <li>Open a new tab. Your favorites are there.</li>
        <li>Press and hold “Check a match”, then tap Edit.</li>
        <li>Delete the address that starts with drawradar.</li>
        <li>Paste, then tap Save.</li>
      </ol>
      <p className="mt-3">
        Then for every code: when SportyBet shows the games, tap the address bar and tap “Check a match”. The games
        come here by themselves.
      </p>
    </details>
  )
}
