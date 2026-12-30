// Works with booking codes in your own browser, because SportyBet and MSport do not answer our server. For the
// check page it opens a SportyBet code, the way a shared link does, and gives its games to DrawRadar. For the
// convert page it asks for the games of a code, or for a code for some games. It never signs in and never bets.

/** The page says "version" first, so it knows whether this add-on can convert codes. */
const VERSION = 2

/** The only addresses it asks: those for booking codes. */
const CODES_AT = {
  sportybet: (country) => `https://www.sportybet.com/api/${country}/orders/share`,
  msport: (country) => `https://www.msport.com/api/${country}/orders/real-sports/order/share`,
}

/** What to call when the games of a tab are there. */
const waiting = new Map()

// From the pages on drawradar.vercel.app. No other website can send anything (see manifest.json).
chrome.runtime.onMessageExternal.addListener((message, { tab }, reply) => {
  if (message === 'hello') return reply('hello')
  if (message === 'version') return reply(VERSION)
  if (message.at) {
    askForCode(message).then((answer) => reply({ answer }), () => reply({ answer: null }))
    return true
  }
  slipOf(message, tab).then((slip) => reply({ slip }))
  return true // The answer comes later.
})

// From read-slip.js, on the SportyBet page.
chrome.runtime.onMessage.addListener(({ slip }, { tab }) => {
  if (slip) waiting.get(tab.id)?.(slip)
})
chrome.tabs.onRemoved.addListener((id) => waiting.get(id)?.('[]'))

async function slipOf({ code, country }, drawRadar) {
  if (!/^[A-Z0-9]{5,10}$/.test(code) || !/^[a-z]{2}$/.test(country)) return '[]'
  const url = `https://www.sportybet.com/${country}/?shareCode=${code}&c=${country}#drawradar`
  const { id } = await chrome.tabs.create({ url, index: drawRadar.index + 1, openerTabId: drawRadar.id })
  const slip = await new Promise((finish) => waiting.set(id, finish))
  waiting.delete(id)
  // Either one can be closed by now, and then there is nothing left to do for it.
  await Promise.allSettled([chrome.tabs.update(drawRadar.id, { active: true }), chrome.tabs.remove(id)])
  return slip
}

/** The games of a code, or a new code for these selections. Your account is not used: no cookies are sent. */
async function askForCode({ at, country, code, selections }) {
  if (!Object.hasOwn(CODES_AT, at) || !/^[a-z]{2}$/.test(country)) return null
  const url = CODES_AT[at](country)
  if (code !== undefined) {
    if (!/^[A-Z0-9]{5,10}$/.test(code)) return null
    return (await fetch(`${url}/${code}`, { credentials: 'omit' })).json()
  }
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'omit',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ selections }),
  })
  return res.json()
}
