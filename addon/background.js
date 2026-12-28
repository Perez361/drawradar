// Opens a SportyBet booking code in your own browser, the way a shared link does, and gives its games to
// DrawRadar. It never signs in and never bets.

/** What to call when the games of a tab are there. */
const waiting = new Map()

// From the check page on drawradar.vercel.app. No other website can send anything (see manifest.json).
chrome.runtime.onMessageExternal.addListener((message, { tab }, reply) => {
  if (message === 'hello') return reply('hello')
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
