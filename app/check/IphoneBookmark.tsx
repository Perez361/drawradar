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
      <summary className="cursor-pointer" style={{ color: 'var(--radar-text)' }}>Set up your DrawRadar bookmark (once)</summary>
      <ol className="list-decimal pl-5 mt-3 space-y-3">
        <li>
          <button
            type="button"
            onClick={copy}
            className="px-3 py-1.5 rounded font-medium"
            style={{ background: 'rgba(0,255,135,0.1)', color: '#00ff87', border: '1px solid rgba(0,255,135,0.3)' }}
          >
            {copied ? 'Copied ✓' : 'Copy the bookmark'}
          </button>
        </li>
        <li>In Safari, open the share menu of this page, tap Add to Favorites, and save it with the name DrawRadar.</li>
        <li>Open a new tab. Press and hold the new favorite, and tap Edit.</li>
        <li>Delete its address, paste what you copied, and save.</li>
      </ol>
      <p className="mt-3">
        From then on: when SportyBet shows the games, tap the address bar and then DrawRadar. The games open here.
      </p>
    </details>
  )
}
