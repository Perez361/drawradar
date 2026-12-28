'use client'

import { useEffect } from 'react'

/** Starts public/sw.js, which receives pictures from the phone's share menu. */
export default function ServiceWorker() {
  useEffect(() => {
    navigator.serviceWorker?.register('/sw.js').catch((error) => console.error('[share]', error))
  }, [])
  return null
}
