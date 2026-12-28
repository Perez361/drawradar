import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import ServiceWorker from './components/ServiceWorker'
import './globals.css'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'DrawRadar — Daily Draw Predictions',
  description: 'AI-powered football draw predictions. Top 10 draw candidates updated daily.',
}

/** The colour of the phone's bar above the page. */
export const viewport: Viewport = { themeColor: '#0e1620' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        {children}
        <ServiceWorker />
      </body>
    </html>
  )
}
