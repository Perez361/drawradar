// Runs on the SportyBet pages that DrawRadar opens for a booking code, and does nothing on any other.
//
// SportyBet adds the games of a code to the slip you already have. So this puts your own slip aside,
// lets SportyBet fill an empty one, reads it, and puts yours back. It clicks nothing.

/** Where SportyBet keeps the slip in your browser. */
const GAMES = 'betslips'
const SLIP = [GAMES, 'betslipsSelections', 'booking_code', 'add_odds_frome', 'pc_add_selection_timestamp', 'desktop_betslip_country']

const LOOK_EVERY_MS = 200
const LONGEST_WAIT_MS = 60_000
/** Once SportyBet has answered, the games are in the slip within this time, or the code has none. */
const FILLED_WITHIN_MS = 5_000
/** The number of games has to stay the same for this long, so that none is still being added. */
const SAME_FOR_MS = 1_000

/** The games that this code put in the empty slip, as SportyBet writes them down. */
async function readSlip(code) {
  const start = Date.now()
  let answeredAt = Infinity
  new PerformanceObserver((list) => {
    // The page asks its own server for the games, with the code in the address.
    const isAnswer = ({ name }) => name.startsWith(`${location.origin}/`) && new URL(name).pathname.includes(code)
    if (list.getEntries().some(isAnswer)) answeredAt = Math.min(answeredAt, Date.now())
  }).observe({ type: 'resource', buffered: true })

  let count = 0
  let changedAt = start
  while (Date.now() < Math.min(start + LONGEST_WAIT_MS, answeredAt + FILLED_WITHIN_MS)) {
    await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS))
    chrome.runtime.sendMessage('still waiting') // Without messages, Chrome puts the add-on to sleep.
    const slip = localStorage.getItem(GAMES) ?? '[]'
    const now = JSON.parse(slip).length
    if (now !== count) changedAt = Date.now()
    count = now
    if (count && Date.now() - changedAt >= SAME_FOR_MS) return slip
  }
  return '[]'
}

if (location.hash === '#drawradar') {
  const yours = SLIP.map((key) => [key, localStorage.getItem(key)])
  const putBack = () => {
    for (const [key, value] of yours) {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    }
  }
  // This runs before SportyBet's own code, which then starts with an empty slip.
  SLIP.forEach((key) => localStorage.removeItem(key))
  addEventListener('pagehide', putBack)
  readSlip(new URLSearchParams(location.search).get('shareCode'))
    .catch(() => '[]')
    .then((slip) => {
      putBack()
      chrome.runtime.sendMessage({ slip })
    })
}
