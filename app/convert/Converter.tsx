'use client'

import { useCallback, useEffect, useState } from 'react'
import { askBet9jaWithAddon, askWithAddon, canConvert, canMakeBet9ja } from '../check/addon'
import IphoneBookmark from '../check/IphoneBookmark'
import { loadFromPawa, lookupBet9jaMarket, makeAtPawa, matchBet9ja, verifyBet9jaCode } from './actions'
import { askBet9jaFromPage, readCoupon, withPageReads } from '@/lib/bet9ja-browser'
import {
  BOOKMAKERS,
  convertBookmark,
  countryAt,
  isBrowserBookmaker,
  MAX_GAMES,
  missingIn,
  pageFor,
  readAnyCode,
  readLegs,
  selectionsFor,
  splitStarted,
  totalOf,
  type Bookmaker,
  type BrowserBookmaker,
  type Brought,
  type LeftOut,
  type Leg,
} from '@/lib/convert'

const card = { background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }
const field = { background: 'var(--radar-bg)', border: '1px solid var(--radar-border)', color: 'var(--radar-text)' }
const button = { background: 'rgba(0,255,135,0.1)', color: '#00ff87', border: '1px solid rgba(0,255,135,0.3)' }
const NAMES = Object.entries(BOOKMAKERS) as Array<[Bookmaker, string]>

interface Job {
  from: Bookmaker
  to: Bookmaker
  code: string
  /** The games to convert. Null until they are known. */
  legs: Leg[] | null
  leftOut: LeftOut[]
}

interface Result {
  code: string | null
  unverified?: boolean
  legs: Leg[]
  leftOut: LeftOut[]
}

/** The visitor leaves this page for the bookmaker's, so what we were doing is kept in the browser. */
const KEPT = 'drawradar-convert'

/** These number their matches in their own way. Our server reads their codes and pairs the games with matches. */
type OwnNumbers = Extract<Bookmaker, '1xbet' | 'bet9ja'>

async function loadFromApi(at: OwnNumbers, code: string): Promise<{ legs: Leg[]; leftOut: LeftOut[] } | { problem: string }> {
  const res = await fetch(`/api/${at}?code=${encodeURIComponent(code)}`).catch(() => null)
  if (at === 'bet9ja' && (!res || res.status >= 500)) {
    const slip = await readCoupon(code)
    if (!slip) return { problem: 'Bet9ja did not return the booking slip to DrawRadar or this browser. Conversion could not start.' }
    return matchBet9ja(slip)
  }
  if (!res) throw noAnswer(at)
  return res.json()
}

/** Our server looks the games up there and makes a code. */
async function makeAtApi(at: OwnNumbers, legs: Leg[]): Promise<Result | { problem: string }> {
  const res = await fetch(`/api/${at}`, { method: 'POST', body: JSON.stringify({ legs }) })
  const answer = await res.json()
  if (at !== 'bet9ja' || !answer.lookupFailed) return answer
  const { makeBet9ja, Bet9jaLookupError } = await import('@/lib/bet9ja-api')
  // The add-on where there is one. Phones have none, so there the page asks Bet9ja itself.
  const request = (await canMakeBet9ja()) ? withPageReads(askBet9jaWithAddon) : askBet9jaFromPage
  try {
    return await makeBet9ja(legs, request, lookupBet9jaMarket, verifyBet9jaCode)
  } catch (error) {
    return { problem: error instanceof Bet9jaLookupError
      ? error.message
      : 'DrawRadar could not confirm a new Bet9ja code. Please try again later.' }
  }
}

/** A text for the visitor, unlike other errors. */
class Problem extends Error {}
const noAnswer = (at: Bookmaker) => new Problem(`${BOOKMAKERS[at]} did not answer. Wait a minute and try again.`)

const ok = <T extends object>(answer: T | { problem: string }): T => {
  if ('problem' in answer) throw new Problem(answer.problem)
  return answer
}

/**
 * Asks for the games of a code, or for a code for some games. Our server is tried first, and then the visitor's
 * browser through the add-on. Null when there is no answer.
 */
async function ask(at: BrowserBookmaker, country: string, question: { code: string } | { selections: ReturnType<typeof selectionsFor> }, addon: boolean) {
  try {
    const res = 'code' in question
      ? await fetch(`/api/${at}?${new URLSearchParams({ c: country, code: question.code })}`)
      : await fetch(`/api/${at}`, { method: 'POST', body: JSON.stringify({ c: country, ...question }) })
    if (res.ok) return (await res.json()) as unknown
  } catch (error) {
    console.error('[convert]', error)
  }
  return addon ? askWithAddon(at, country, question) : null
}

/** Makes a code. MSport refuses all games if it misses one, so then both halves are tried. */
async function makeCode(at: BrowserBookmaker, country: string, legs: Leg[], addon: boolean): Promise<Result> {
  const send = async (list: Leg[]) => {
    const answer = (await ask(at, country, { selections: selectionsFor(at, list) }, addon)) as { data?: { shareCode?: string } } | null
    if (!answer) throw noAnswer(at)
    return answer.data?.shareCode ?? null
  }
  const possible = async (list: Leg[]): Promise<Leg[]> => {
    if (await send(list)) return list
    if (list.length === 1) return []
    const half = Math.ceil(list.length / 2)
    return [...(await possible(list.slice(0, half))), ...(await possible(list.slice(half)))]
  }
  const list = await possible(legs)
  const code = list.length ? await send(list) : null
  const made = code ? readLegs(at, await ask(at, country, { code }, addon)) : []
  return { code: made.length ? code : null, legs: made, leftOut: missingIn(legs, made, BOOKMAKERS[at]) }
}

export default function Converter({ country, isPhone }: { country: string; isPhone: boolean }) {
  const [from, setFrom] = useState<Bookmaker>('sportybet')
  const [to, setTo] = useState<Bookmaker>('msport')
  const [typed, setTyped] = useState('')
  const [withAddon, setWithAddon] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [job, setJob] = useState<Job | null>(null)
  const [result, setResult] = useState<Result | null>(null)

  /** Runs one step, and shows what went wrong if it fails. */
  const run = useCallback(async (step: () => Promise<void>) => {
    setBusy(true)
    setProblem('')
    try {
      await step()
    } catch (error) {
      if (!(error instanceof Problem)) console.error('[convert]', error)
      setProblem(error instanceof Problem ? error.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }, [])

  const finish = useCallback((done: Job, made: Result) => {
    const leftOut = [...done.leftOut, ...made.leftOut]
    setResult({ ...made, leftOut })
    if (!made.code) setProblem(`${BOOKMAKERS[done.to]} has none of these games and bets, so there is no code.`)
  }, [])

  /** Goes on once the games are known. */
  const goOn = useCallback(async (current: Job, legs: Leg[], leftOut: LeftOut[], addon: boolean) => {
    const { open, leftOut: started } = splitStarted(legs)
    const next = { ...current, legs: open.slice(0, MAX_GAMES), leftOut: [...leftOut, ...started] }
    setJob(next)
    if (!next.legs.length) throw new Problem('All games of this code have started, or cannot be converted.')
    if (next.to === 'betpawa') return finish(next, ok(await makeAtPawa(next.legs)))
    if (next.to === '1xbet' || next.to === 'bet9ja') return finish(next, ok(await makeAtApi(next.to, next.legs)))
    try {
      finish(next, await makeCode(next.to, countryAt(next.to, country), next.legs, addon))
    } catch (error) {
      // Without the add-on the visitor can still make the code with the bookmark.
      if (addon || !(error instanceof Problem)) throw error
    }
  }, [country, finish])

  useEffect(() => {
    canConvert().then(setWithAddon)
    const [, brought] = location.hash.split('answer=')
    if (!brought) return
    history.replaceState(null, '', location.pathname)
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Job | null
    localStorage.removeItem(KEPT)
    if (!kept) return
    // The visitor comes back from the bookmaker, so the page takes up where it was.
    setFrom(kept.from)
    setTo(kept.to)
    setTyped(kept.code)
    setJob(kept)
    void run(async () => {
      const { code, slip } = JSON.parse(decodeURIComponent(brought)) as Brought
      const isMaking = kept.legs !== null
      const at = (isMaking ? kept.to : kept.from) as BrowserBookmaker
      if (slip === 'refused') throw noAnswer(at)
      const legs = readLegs(at, slip)
      if (isMaking) {
        return finish(kept, { code: legs.length ? (code ?? null) : null, legs, leftOut: missingIn(kept.legs!, legs, BOOKMAKERS[at]) })
      }
      if (!legs.length) throw new Problem(`${BOOKMAKERS[at]} has no games for this code. It may be wrong or expired.`)
      await goOn(kept, legs, [], false)
    })
  }, [finish, goOn, run])

  const leaveFor = (at: BrowserBookmaker, current: Job) => {
    localStorage.setItem(KEPT, JSON.stringify(current))
    const c = countryAt(at, country)
    location.href = pageFor(at, current.legs ? { c, selections: selectionsFor(at, current.legs) } : { c, code: current.code })
  }

  const start = () => {
    setResult(null)
    setJob(null)
    const code = readAnyCode(typed)
    if (!code) return setProblem('This is not a booking code. It has 5 to 10 letters and digits.')
    if (from === to) return setProblem('Choose two different bookmakers.')
    const first: Job = { from, to, code, legs: null, leftOut: [] }
    void run(async () => {
      if (!isBrowserBookmaker(from)) {
        const found = ok(await (from === 'betpawa' ? loadFromPawa(code) : loadFromApi(from, code)))
        return goOn(first, found.legs, found.leftOut, withAddon)
      }
      const answer = await ask(from, countryAt(from, country), { code }, withAddon)
      if (!answer) {
        if (!withAddon) return leaveFor(from, first)
        throw noAnswer(from)
      }
      const legs = readLegs(from, answer)
      if (!legs.length) throw new Problem(`${BOOKMAKERS[from]} has no games for this code. It may be wrong or expired.`)
      await goOn(first, legs, [], withAddon)
    })
  }

  const waitsForTap = !busy && !result && job?.legs?.length && isBrowserBookmaker(job.to) && !withAddon ? job.to : null

  return (
    <>
      <form className="rounded-xl p-4 sm:p-6 mb-6" style={card} onSubmit={(e) => { e.preventDefault(); start() }}>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <Choice label="From" options={NAMES} value={from} onChange={setFrom} />
          <Choice label="To" options={NAMES} value={to} onChange={setTo} />
        </div>
        <label htmlFor="code" className="block text-sm mb-1" style={{ color: 'var(--radar-muted)' }}>{BOOKMAKERS[from]} code</label>
        <div className="flex flex-wrap gap-2">
          <input
            id="code"
            required
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="flex-1 min-w-[8rem] rounded px-3 py-2 text-base sm:text-sm"
            style={field}
          />
          <button type="submit" disabled={busy} className="px-4 py-2 rounded text-sm font-medium disabled:opacity-50" style={button}>
            {busy ? 'Converting…' : 'Convert'}
          </button>
        </div>
        {problem && <p role="status" className="text-sm mt-3" style={{ color: '#f59e0b' }}>{problem}</p>}
        {!withAddon && <BookmarkHelp isPhone={isPhone} />}
      </form>

      {waitsForTap && job && (
        <section className="rounded-xl p-4 sm:p-6 mb-6" style={card}>
          <h2 className="font-semibold mb-2">One more step</h2>
          <p className="text-sm mb-3" style={{ color: 'var(--radar-muted)' }}>
            The games are ready. Open {BOOKMAKERS[waitsForTap]}, and tap your bookmark there once more.
          </p>
          <button type="button" className="px-4 py-2 rounded text-sm font-medium" style={button} onClick={() => leaveFor(waitsForTap, job)}>
            Open {BOOKMAKERS[waitsForTap]}
          </button>
        </section>
      )}

      {result?.code && job && <NewCode code={result.code} job={job} legs={result.legs} unverified={result.unverified} />}
      <Games title={result?.unverified ? 'Submitted games (unverified)' : 'Games'} legs={result?.legs ?? job?.legs ?? []} />
      <LeftOutGames games={result?.leftOut ?? job?.leftOut ?? []} />
    </>
  )
}

function Choice({ label, options, value, onChange }: { label: string; options: typeof NAMES; value: Bookmaker; onChange: (value: Bookmaker) => void }) {
  return (
    <label className="block text-sm" style={{ color: 'var(--radar-muted)' }}>
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Bookmaker)}
        className="block w-full mt-1 rounded px-3 py-2 text-base sm:text-sm"
        style={field}
      >
        {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
    </label>
  )
}

function BookmarkHelp({ isPhone }: { isPhone: boolean }) {
  return (
    <>
      <p className="text-sm mt-3" style={{ color: 'var(--radar-muted)' }}>
        {isPhone
          ? 'When SportyBet or MSport opens, tap the address bar and tap your bookmark “Convert a code”.'
          : 'Use the DrawRadar Chrome add-on (version 3 for Bet9ja). The bookmark works with SportyBet and MSport.'}
      </p>
      <IphoneBookmark title="Make the bookmark (only once)" addressFor={(origin) => convertBookmark(`${origin}/convert`)} name="Convert a code">
        Then for every code: tap Convert. When the bookmaker’s page is open, tap the address bar and tap “Convert a
        code”. You come back here by yourself.
      </IphoneBookmark>
    </>
  )
}

function NewCode({ code, job, legs, unverified }: { code: string; job: Job; legs: Leg[]; unverified?: boolean }) {
  const [copied, setCopied] = useState(false)
  const total = totalOf(legs)
  return (
    <section className="rounded-xl p-4 sm:p-6 mb-6 text-center" style={{ ...card, borderColor: 'rgba(0,255,135,0.3)' }}>
      <h2 className="text-sm" style={{ color: 'var(--radar-muted)' }}>Your {BOOKMAKERS[job.to]} code</h2>
      {unverified && <p role="status" className="mt-2 text-sm" style={{ color: '#f59e0b' }}>
        Bet9ja issued this code, but DrawRadar could not verify the slip. Check the selections and odds on Bet9ja.
      </p>}
      {!!job.legs && legs.length < job.legs.length && <p className="mt-2 text-sm" style={{ color: '#f59e0b' }}>
        {legs.length} of {job.legs.length} games {unverified ? 'submitted' : 'included'}. See the omitted games below.
      </p>}
      <p className="text-3xl font-bold my-2 tracking-wider" style={{ color: '#00ff87' }}>{code}</p>
      {total && <p className="text-sm mb-3 tabular-nums" style={{ color: 'var(--radar-muted)' }}>Total odds {total.toFixed(2)}</p>}
      <button
        type="button"
        className="px-4 py-2 rounded text-sm font-medium"
        style={button}
        onClick={async () => { await navigator.clipboard.writeText(code); setCopied(true) }}
      >
        {copied ? 'Copied ✓' : 'Copy the code'}
      </button>
    </section>
  )
}

function Games({ title, legs }: { title: string; legs: Leg[] }) {
  if (!legs.length) return null
  return (
    <section className="rounded-xl mb-6 overflow-hidden" style={card}>
      <h2 className="px-4 py-3 font-semibold" style={{ borderBottom: '1px solid var(--radar-border)' }}>{title} ({legs.length})</h2>
      <ul>
        {legs.map((l, i) => (
          <li key={i} className="flex gap-3 px-4 py-2 text-sm">
            <span className="flex-1 min-w-0">
              {l.teams}
              <span className="block" style={{ color: 'var(--radar-muted)' }}>{l.bet}</span>
            </span>
            {l.odds && <span className="font-semibold tabular-nums">{l.odds.toFixed(2)}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

function LeftOutGames({ games }: { games: LeftOut[] }) {
  if (!games.length) return null
  return (
    <section className="rounded-xl mb-6 overflow-hidden" style={{ ...card, borderColor: 'rgba(245,158,11,0.4)' }}>
      <h2 className="px-4 py-3 font-semibold" style={{ color: '#f59e0b', borderBottom: '1px solid var(--radar-border)' }}>Left out ({games.length})</h2>
      <ul>
        {games.map(({ leg, reason }, i) => (
          <li key={i} className="px-4 py-2 text-sm">
            {leg.teams}
            <span className="block" style={{ color: 'var(--radar-muted)' }}>{leg.bet} · {reason}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}