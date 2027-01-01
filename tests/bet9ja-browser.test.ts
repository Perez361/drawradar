import assert from 'node:assert/strict'
import test from 'node:test'
import { readCoupon } from '../lib/bet9ja-browser.ts'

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
