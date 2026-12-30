'use client'

import { useState, type ReactNode } from 'react'

interface Props {
  title: string
  /** The bookmark's address, for this website. */
  addressFor: (origin: string) => string
  /** What Safari calls the bookmark: the name of this page. */
  name: string
  open?: boolean
  /** How to use it. */
  children: ReactNode
}

/** How to make a bookmark that works on a bookmaker's page. An iPhone has no add-ons for this. */
export default function IphoneBookmark({ title, addressFor, name, open, children }: Props) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(addressFor(location.origin))
    setCopied(true)
  }
  return (
    <details open={open} className="text-sm mt-3" style={{ color: 'var(--radar-muted)' }}>
      <summary className="cursor-pointer" style={{ color: 'var(--radar-text)' }}>{title}</summary>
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
        <li>Press and hold “{name}”, then tap Edit.</li>
        <li>Delete the address that starts with drawradar.</li>
        <li>Paste, then tap Save.</li>
      </ol>
      <p className="mt-3">{children}</p>
    </details>
  )
}
