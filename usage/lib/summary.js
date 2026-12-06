/**
 * Usage aggregation for the usage status bar.
 *
 * Everything here is a pure fold over durable session events plus two
 * filesystem facts (which session directories were written today, and when).
 * The model id rides along untouched: each usage sample is priced with the
 * model in effect where it appears, so a session that switches models keeps
 * one tariff per part instead of labelling the whole history with the last one.
 * The browser half never computes cost: it only formats this snapshot so the
 * status bar and any other reader agree on one set of numbers.
 *
 * Cost model: official DeepSeek V4.1 Flash and V4 Pro list prices per million
 * tokens, peak versus off-peak, with the same peak windows the reference plugin
 * uses (Beijing weekdays 09:00–12:00 and 14:00–18:00). Cache writes are priced
 * as uncached input.
 *
 * Every route the harness ships authenticates with an API key or token, so the
 * reference plugin's api / free / dist split has no counterpart here: `free`
 * would always be zero and `dist` only appears for non-DeepSeek providers,
 * whose prices this table cannot know. One estimated figure per period is
 * therefore both sufficient and honest.
 */
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Beijing is UTC+8 with no daylight saving. */
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

/** CNY per million tokens, per model and tariff window. */
const RATES = {
  'deepseek-flash': {
    off: { hit: 0.02, miss: 1, out: 4 },
    peak: { hit: 0.04, miss: 2, out: 8 },
  },
  'deepseek-v4-pro': {
    off: { hit: 0.15, miss: 4.5, out: 13.5 },
    peak: { hit: 0.3, miss: 9, out: 27 },
  },
}

/** Retired or alternate ids billed at the Flash price. */
const RATE_ALIASES = {
  'deepseek-v4-flash': 'deepseek-flash',
  'deepseek-v4-flash-vision-exp': 'deepseek-flash',
  'deepseek-v4.1-flash': 'deepseek-flash',
}

/** Any unknown model is estimated at the Flash price rather than guessed at another. */
const DEFAULT_MODEL = 'deepseek-flash'

/** Earliest instant of the current Beijing calendar day. */
export function beijingDayStart(now) {
  const shifted = now + BEIJING_OFFSET_MS
  return Math.floor(shifted / DAY_MS) * DAY_MS - BEIJING_OFFSET_MS
}

/** Whether an instant falls in a Beijing weekday peak window. */
export function isPeak(time) {
  const beijing = new Date(time + BEIJING_OFFSET_MS)
  const day = beijing.getUTCDay()
  if (day === 0 || day === 6) return false
  const hour = beijing.getUTCHours() + beijing.getUTCMinutes() / 60
  return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18)
}


/** Coerce a provider figure to a non-negative finite number. */
function positive(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

/** Split one provider usage report into the four disjoint billing buckets. */
export function bucketsOf(usage) {
  if (usage === null || typeof usage !== 'object') return null
  const buckets = {
    input: positive(usage.inputTokens ?? usage.uncachedInputTokens),
    hit: positive(usage.cacheReadTokens),
    write: positive(usage.cacheWriteTokens),
    out: positive(usage.outputTokens),
  }
  return buckets.input + buckets.hit + buckets.write + buckets.out > 0 ? buckets : null
}

/** Tariff table one model id is billed at, falling back to Flash for unknown ids. */
export function rateFor(model) {
  if (typeof model === 'string') {
    const key = RATE_ALIASES[model] || model
    if (Object.prototype.hasOwnProperty.call(RATES, key)) return RATES[key]
  }
  return RATES[DEFAULT_MODEL]
}

/** Cost of one usage sample, in CNY. */
export function priceOf(buckets, peak, model) {
  const tariff = rateFor(model)
  const rate = peak ? tariff.peak : tariff.off
  return (buckets.hit * rate.hit + (buckets.input + buckets.write) * rate.miss + buckets.out * rate.out) / 1_000_000
}

/** Add one usage sample's tokens into a running token total. */
function addTokens(target, buckets) {
  target.input += buckets.input
  target.hit += buckets.hit
  target.write += buckets.write
  target.out += buckets.out
}

/** One accumulator: a session as a whole, or one model inside it. */
function emptyStats() {
  return {
    total: 0,
    day: 0,
    tokens: { input: 0, hit: 0, write: 0, out: 0 },
    dayTokens: { input: 0, hit: 0, write: 0, out: 0 },
    cache: { read: 0, prompt: 0 },
    request: null,
    context: { used: 0, window: 0 },
  }
}

/** Fold one usage sample into an accumulator, priced for its own model. */
function accumulate(stats, buckets, time, dayStart, peak, model) {
  const cost = priceOf(buckets, peak, model)
  const prompt = buckets.input + buckets.hit + buckets.write
  stats.total += cost
  addTokens(stats.tokens, buckets)
  stats.cache.read += buckets.hit
  stats.cache.prompt += prompt
  if (time >= dayStart) {
    stats.day += cost
    addTokens(stats.dayTokens, buckets)
  }
  if (prompt > 0) {
    stats.request = { read: buckets.hit, prompt }
    stats.context.used = prompt
  }
}

/**
 * Fold a complete session log into the numbers the status bar shows.
 *
 * Two views come out of one pass: the session as a whole (every model it ran)
 * and one slice per model, because a session that switches models is really two
 * budgets and the bar should be able to read either. Pricing stays per request,
 * so a slice never borrows another model's tariff.
 *
 * @param events - durable session events in log order.
 * @param dayStart - inclusive start of the current Beijing day.
 * @returns whole-session totals, per-model totals, cache rates, and context.
 */
export function foldEvents(events, dayStart) {
  const all = emptyStats()
  /** One accumulator per model id seen in the log. */
  const models = new Map()
  let contextWindow = 0
  /** Durable selection the session will use next (`model/selection`). */
  let planned = null
  /** Model of the request that is producing messages right now (`request/header`). */
  let requested = null

  const statsFor = (model) => {
    const key = typeof model === 'string' && model !== '' ? model : 'unknown'
    let stats = models.get(key)
    if (stats === undefined) {
      stats = emptyStats()
      models.set(key, stats)
    }
    return stats
  }

  for (const event of events) {
    if (event === null || typeof event !== 'object') continue
    if (event.type === 'model/selection') {
      // A live session logs one of these per switch, with no request in between,
      // so this is the only place a planned model can be read before use.
      const data = event.data || {}
      if (typeof data.model === 'string' && data.model !== '') planned = data.model
      continue
    }
    if (event.type === 'request/header') {
      // Every request records the route it actually runs, so a message is priced
      // with the model of its own request rather than the session's first one.
      const config = event.data && event.data.header ? event.data.header.config : undefined
      if (config && typeof config.model === 'string' && config.model !== '') requested = config.model
      continue
    }
    if (event.type === 'request/context') {
      const data = event.data || {}
      if (typeof data.contextWindow === 'number' && data.contextWindow > 0) contextWindow = data.contextWindow
      if (typeof data.model === 'string' && data.model !== '') requested = data.model
      continue
    }
    if (event.type !== 'assistant/message') continue
    const buckets = bucketsOf(event.data ? event.data.usage : undefined)
    if (buckets === null) continue

    const time = typeof event.time === 'number' ? event.time : 0
    const model = requested ?? planned
    const peak = isPeak(time)
    accumulate(all, buckets, time, dayStart, peak, model)
    accumulate(statsFor(model), buckets, time, dayStart, peak, model)
  }

  all.model = planned ?? requested
  all.requestModel = requested

  const slices = {}
  for (const [model, stats] of models) {
    slices[model] = {
      total: stats.total,
      // `today` mirrors the session aggregate's name so a reader never has to
      // know that the fold calls the same number `day`; keep `day` for 0.6.0.
      today: stats.day,
      day: stats.day,
      tokens: stats.tokens,
      dayTokens: stats.dayTokens,
      cache: stats.cache,
      request: stats.request,
      context: { used: stats.context.used, window: contextWindow },
    }
  }

  return {
    total: all.total,
    day: all.day,
    tokens: all.tokens,
    dayTokens: all.dayTokens,
    cache: all.cache,
    request: all.request,
    context: { used: all.context.used, window: contextWindow },
    model: all.model,
    requestModel: all.requestModel,
    models: slices,
  }
}

/** The harness data root, resolved the same way the runtime resolves it. */
export function sessionsRoot() {
  const configured = (process.env.DSH_HOME || '').trim()
  const home = configured === '' ? path.join(os.homedir(), '.dsh') : configured
  return path.join(home, 'sessions')
}

/**
 * Session ids whose log files were written on or after `since`.
 * The directory layout is `<root>/<project>/<session id>/session.v*.jsonl[.zstd]`.
 */
export async function recentSessionIds(since) {
  const root = sessionsRoot()
  const ids = new Map()
  let projects
  try {
    projects = await fs.readdir(root, { withFileTypes: true })
  } catch {
    return []
  }
  for (const project of projects) {
    if (!project.isDirectory()) continue
    const projectDir = path.join(root, project.name)
    let sessions
    try {
      sessions = await fs.readdir(projectDir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const session of sessions) {
      if (!session.isDirectory()) continue
      const dir = path.join(projectDir, session.name)
      let files
      try {
        files = await fs.readdir(dir)
      } catch {
        continue
      }
      let newest = 0
      for (const file of files) {
        if (!/^session\..+\.jsonl(\.zstd)?$/.test(file)) continue
        try {
          const stat = await fs.stat(path.join(dir, file))
          if (stat.mtimeMs > newest) newest = stat.mtimeMs
        } catch {
          // A log that disappears between listing and stat is simply not a candidate.
        }
      }
      if (newest >= since) ids.set(session.name, newest)
    }
  }
  return Array.from(ids, ([id, mtime]) => ({ id, mtime }))
}

/** Directory listing cache: the day's candidate set changes slowly enough for a minute. */
const LISTING_TTL_MS = 60_000
let listing = { at: 0, dayStart: 0, entries: [] }

/** Fold cache: unchanged sessions are not replayed on every poll. */
const FOLDS = new Map()
const FOLD_TTL_MS = 60_000
const FOLD_LIMIT = 64

/**
 * Replay one session at most once per TTL (or whenever its log changed).
 * @param sessionQuery - host session-read service.
 * @param entry - session id plus the log mtime observed during listing.
 * @param dayStart - current Beijing day start; a new day invalidates entries.
 * @param force - skip the cache, used for the live session the bar displays.
 */
async function foldSession(sessionQuery, entry, dayStart, force) {
  const cached = FOLDS.get(entry.id)
  const fresh = cached !== undefined
    && cached.mtime === entry.mtime
    && cached.dayStart === dayStart
    && Date.now() - cached.at < FOLD_TTL_MS
  if (fresh && !force) return cached.folded
  try {
    const snapshot = await sessionQuery.readSession(entry.id)
    const folded = foldEvents(snapshot.events, dayStart)
    if (FOLDS.size >= FOLD_LIMIT) FOLDS.delete(FOLDS.keys().next().value)
    FOLDS.set(entry.id, { at: Date.now(), mtime: entry.mtime, dayStart, folded })
    return folded
  } catch {
    // Unreadable or migrating sessions contribute nothing rather than failing the bar.
    return null
  }
}

/** Run `worker` over `items` with bounded concurrency. */
async function mapLimit(items, limit, worker) {
  let next = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      await worker(items[index], index)
    }
  })
  await Promise.all(runners)
}

/** Wire shape for one session: raw numbers, formatted by the browser half. */
function toWire(folded) {
  return {
    total: folded.total,
    today: folded.day,
    tokens: folded.tokens,
    dayTokens: folded.dayTokens,
    cache: folded.cache,
    request: folded.request,
    context: folded.context,
    model: folded.model,
    requestModel: folded.requestModel,
    models: folded.models,
  }
}

/**
 * Build the snapshot the status bar polls.
 * @param sessionQuery - host session-read service (`ctx.sessionQuery`).
 * @param sessionId - the session currently in view, if any.
 * @returns today across every session plus the viewed session's own numbers.
 */
export async function buildSummary(sessionQuery, sessionId) {
  const now = Date.now()
  const dayStart = beijingDayStart(now)
  if (dayStart !== listing.dayStart || now - listing.at >= LISTING_TTL_MS) {
    listing = { at: now, dayStart, entries: await recentSessionIds(dayStart) }
  }
  const recent = listing.entries.slice()
  if (sessionId && !recent.some(entry => entry.id === sessionId)) {
    recent.push({ id: sessionId, mtime: now })
  }

  const folded = new Map()
  await mapLimit(recent, 4, async (entry) => {
    const value = await foldSession(sessionQuery, entry, dayStart, entry.id === sessionId)
    if (value !== null) folded.set(entry.id, value)
  })

  let today = 0
  /** Today's spend per model, across every session written today. */
  const todayByModel = {}
  for (const value of folded.values()) {
    today += value.day
    for (const [model, slice] of Object.entries(value.models)) {
      todayByModel[model] = (todayByModel[model] || 0) + slice.day
    }
  }

  const current = sessionId ? folded.get(sessionId) : undefined
  return {
    now,
    dayStart,
    today,
    todayByModel,
    sessions: folded.size,
    session: current === undefined ? null : toWire(current),
  }
}
