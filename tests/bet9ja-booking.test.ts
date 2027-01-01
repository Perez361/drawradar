import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { Bet9jaLookupError, makeBet9ja } from '../lib/bet9ja-api.ts'

const leg = {
  match: '72340262', market: '1', line: '', outcome: '1', isFootball: true,
  kickoff: Date.parse('2099-01-01T15:00:00Z'), teams: 'Southampton vs Cardiff City', bet: 'Home', odds: 1.9,
}

test('only lookup failures signal a browser retry', async (t) => {
  t.mock.method(console, 'error', () => {})
  await assert.rejects(makeBet9ja([leg], async () => { throw Error('offline') }), Bet9jaLookupError)
  const missing = await makeBet9ja([leg], async <T>() => ({ D: {} }) as T)
  assert.equal(missing.leftOut[0].reason, 'match not found at Bet9ja')
})

test('one failed first-half lookup never books a partial slip and can recover by event ID', async (t) => {
  t.mock.method(console, 'error', () => {})
  const firstHalf = { ...leg, teams: 'Bristol City vs West Ham United', match: '72340250',
    market: '68', line: 'total=0.5', outcome: '12', bet: '1st Half - Over 0.5' }
  const common = { C: '2540', GN: 'Championship', SG: 'England', STARTDATEUTC: new Date(leg.kickoff).toISOString() }
  const game = { ...common, ID: 887404714, DS: 'Bristol City - West Ham', O: { 'S_OU@0.5_O': '1.02' } }
  const other = { ...common, ID: 123, DS: 'Southampton - Cardiff City', O: { S_1X2_1: '1.95' } }
  const odds = { '123$S_1X2_1': '1.95', '887404714$S_OU1T@0.5_O': '1.33' }
  let submitted = 0
  const request = async <T>(url: string, form?: Record<string, string>) => {
    if (url.includes('SearchV2')) return { D: { S: { '1': { E: [game, other] } } } } as T
    if (url.includes('GetEvent')) throw Error('unavailable')
    if (url.includes('BookABetV2')) {
      submitted++
      assert.deepEqual(JSON.parse(form!.BETSLIP).BETS[0].ODDS, odds)
      return { status: 1, data: [{ RIS: 'ABC123' }] } as T
    }
    return { R: 'OK', D: { O: odds } } as T
  }
  await assert.rejects(makeBet9ja([leg, firstHalf], request), /Bristol City/)
  await assert.rejects(makeBet9ja([leg, firstHalf], request, async () => ({ D: other })), Bet9jaLookupError)
  assert.equal(submitted, 0)
  const result = await makeBet9ja([leg, firstHalf], request, async (id, sid) => {
    assert.equal(id, game.ID)
    assert.equal(sid, 'S_OU1T@0.5_O')
    return { D: { ...game, O: { [sid]: '1.33' } } }
  })
  assert.equal(submitted, 1)
  assert.equal(result.legs.length, 2)
  assert.deepEqual(result.leftOut, [])
})

test('add-on books only a zero-stake slip and verifies it before returning the code', async () => {
  let bookings = 0
  let offline = false
  const event = { ID: 123, DS: 'Southampton - Cardiff City', STARTDATEUTC: '2099-01-01T15:00:00Z' }
  const fetch = async (url: URL, options: RequestInit) => {
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    if (url.pathname.endsWith('/SearchV2')) return Response.json({ D: { S: { '1': { E: [event] } } } })
    if (url.pathname.endsWith('/GetEvent')) return Response.json({ D: { ...event, O: { S_1X2_1: '1.95' } } })
    if (url.pathname.endsWith('/BookABetV2')) {
      bookings++
      const slip = JSON.parse((options.body as URLSearchParams).get('BETSLIP')!)
      assert.equal(slip.BETS[0].STAKE, 0)
      return Response.json({ status: 1, data: [{ RIS: 'ABC123' }] })
    }
    assert.equal(url.searchParams.get('couponCode'), 'ABC123')
    if (offline) throw Error('verification unavailable')
    return Response.json({ R: 'OK', D: { O: { '123$S_1X2_1': {} } } })
  }
  const listener = { addListener() {} }
  const chrome = { runtime: { onMessageExternal: listener, onMessage: listener }, tabs: { onRemoved: listener } }
  const script = readFileSync(new URL('../addon/background.js', import.meta.url), 'utf8')
  const ask = runInNewContext(script + '\naskForCode', { chrome, fetch, URL, URLSearchParams, AbortSignal })
  const request = (url: string, form?: Record<string, string>) => ask({ at: 'bet9ja', url, form })
  assert.equal(await request('https://example.com/other'), null)
  const result = await makeBet9ja([leg], request)
  assert.equal(result.code, 'ABC123')
  assert.equal(result.legs[0].odds, 1.95)
  assert.equal(bookings, 1)
  offline = true
  const retry = await makeBet9ja([leg], request)
  assert.equal(retry.unverified, true)
  assert.equal(retry.code, 'ABC123')
  assert.equal(retry.legs[0].odds, null)
  assert.equal(bookings, 2)
  const verified = await makeBet9ja([leg], request, undefined, async (code) => {
    assert.equal(code, 'ABC123')
    return ['123$S_1X2_1']
  })
  assert.equal(verified.unverified, undefined)
  assert.equal(verified.legs[0].odds, 1.95)
  assert.equal(bookings, 3)
})

test('search odds avoid the extra event lookup for the matched game only', async () => {
  const event = { ID: 123, DS: 'Southampton - Cardiff City', STARTDATEUTC: '2099-01-01T15:00:00Z',
    C: '33', GN: 'League', SG: 'England', O: { S_1X2_1: '1.97' } }
  const paths: string[] = []
  const result = await makeBet9ja([leg], async <T>(url: string) => {
    paths.push(new URL(url).pathname.split('/').pop()!)
    if (url.includes('SearchV2')) return { D: { S: { '1': { E: [{ ...event, ID: 456, DS: 'Other - Teams' }, event] } } } } as T
    if (url.includes('BookABetV2')) return { status: 1, data: [{ RIS: 'ABC123' }] } as T
    return { R: 'OK', D: { O: { '123$S_1X2_1': {} } } } as T
  })
  assert.deepEqual(paths, ['SearchV2', 'BookABetV2', 'GetBookABetCouponV2'])
  assert.equal(result.legs[0].odds, 1.97)
  assert.equal(result.unverified, undefined)
})
