import assert from 'node:assert/strict'
import test from 'node:test'
import { readCoupon, withPageReads } from '../lib/bet9ja-browser.ts'
import { makeBet9ja } from '../lib/bet9ja-api.ts'

test('first-half odds missing from search can be loaded and verified from the page', async (t) => {
  const event = { ID: 887404714, DS: 'Bristol City - West Ham', STARTDATEUTC: '2099-01-01T15:00:00Z',
    C: '123', GN: 'League', SG: 'England', O: { 'S_OU@0.5_O': '1.02' } }
  const leg = { teams: 'Bristol City vs West Ham United', kickoff: Date.parse(event.STARTDATEUTC),
    match: '72340250', isFootball: true, market: '68', line: 'total=0.5', outcome: '12', bet: 'First half over 0.5', odds: 1.31 }
  const reads: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(options.credentials, 'omit')
    assert.equal(options.body, undefined)
    const request = new URL(url)
    reads.push(request.pathname.split('/').pop()!)
    if (request.pathname.endsWith('/GetEvent')) {
      assert.equal(request.searchParams.get('EVENTID'), '887404714')
      return Response.json({ D: { ...event, O: { 'S_OU1T@0.5_O': '1.33' } } })
    }
    assert.equal(request.searchParams.get('couponCode'), 'ABC123')
    return Response.json({ R: 'OK', D: { O: { '887404714$S_OU1T@0.5_O': {} } } })
  })
  const request = withPageReads(async <T>(url: string, form?: Record<string, string>) => {
    if (!form) throw Error('lookup failed')
    if (url.includes('SearchV2')) return { D: { S: { '1': { E: [event] } } } } as T
    assert.deepEqual(JSON.parse(form.BETSLIP).BETS[0].ODDS, { '887404714$S_OU1T@0.5_O': '1.33' })
    return { status: 1, data: [{ RIS: 'ABC123' }] } as T
  })
  const result = await makeBet9ja([leg], request)
  assert.deepEqual(reads, ['GetEvent', 'GetBookABetCouponV2'])
  assert.equal(result.code, 'ABC123')
  assert.equal(result.legs[0].odds, 1.33)
  assert.equal(result.unverified, undefined)
})

test('a failed booking is never resubmitted by the page', async (t) => {
  const page = t.mock.method(globalThis, 'fetch', async () => Response.json({}))
  const request = withPageReads(async () => { throw Error('unknown booking status') })
  await assert.rejects(request('https://apigw.bet9ja.com/sportsbook/placebet/BookABetV2', { BETSLIP: '{}' }), /unknown booking status/)
  assert.equal(page.mock.callCount(), 0)
})

test('Bet9ja retry sends no credentials and returns only coupon fields', async (t) => {
  const game = { E_ID: 12, E_NAME: 'A - B', SPORT_ID: 1, STARTDATEUTC: '2030-05-01T12:00:00Z', V: '1.26' }
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(new URL(url).searchParams.get('couponCode'), '67GB9GW')
    assert.equal(options.credentials, 'omit')
    return Response.json({ R: 'OK', D: { extra: true, O: { '12$S_1X2_1': { ...game, extra: true } } } })
  })
  const result = await readCoupon('67GB9GW')
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { R: 'OK', D: { O: { '12$S_1X2_1': game } } })
})

test('Bet9ja retry distinguishes blocked requests from unknown codes', async (t) => {
  const responses = [new Response('Access denied', { status: 403 }), new Response('<html>'), Response.json({ R: 'KO' })]
  t.mock.method(globalThis, 'fetch', async () => responses.shift())
  assert.equal(await readCoupon('67GB9GW'), null)
  assert.equal(await readCoupon('67GB9GW'), null)
  assert.equal((await readCoupon('INVALID'))?.R, 'KO')
})
