import { NextResponse } from 'next/server'

/**
 * Only reached when public/sw.js was not running yet, for example right after installing. The picture
 * is not read here, because it should not leave the phone. Opening /check starts sw.js for the next try.
 */
export function POST(req: Request) {
  return NextResponse.redirect(new URL('/check?shared=again', req.url), 303)
}
