/**
 * Usage aggregation for the DeepSeek V4.1 Flash status bar.
 *
 * Everything here is a pure fold over durable session events plus two
 * filesystem facts (which session directories were written today, and when).
 * Only requests made on DeepSeek's own API-key provider are counted: the
 * harness logs that provider as `deepseek-account`, while trial/free pools and
 * title-generation providers are not our spend and never enter these totals.
 * Each counted sample is priced with the model in effect where it appears, so
 * a session that switches models keeps one tariff per part instead of labelling
 * the whole history with the last one. Model ids are canonicalized first: the
 * same Flash release ships as `deepseek-flash`, `deepseek-v4.1-flash` and dated
 * checkpoints like `deepseek-v4.1-flash-1214`, all at one price and one slice.
 * The browser half never computes cost: it only formats this snapshot so the
 * status bar and any other reader agree on one set of numbers.
 *
 * Pricing is configuration, not code behaviour: `config.prices` holds one unit
 * price per model (CNY per million tokens, with separate peak/off-peak rows).
 * The published DeepSeek Flash/Pro rates below are only the shipped defaults;
 * a profile can override, extend, or remove any model by canonical id. A model
 * with a configured price is billed at that rate; a model without one is never
 * billed at a made-up rate — its sample contributes zero cost and is marked
 * `priced: false`, so the browser half shows token consumption instead.
 * Cache writes are priced as uncached input, and the peak windows follow the
 * reference plugin (Beijing weekdays 09:00–12:00 and 14:00–18:00).
 *
 * The `metric` config selects what the first clause reads: `auto` (the
 * default) charges priced models and counts tokens for the rest, `cost` shows
 * money for every model, and `tokens` counts tokens for every model.
 */
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Beijing is UTC+8 with no daylight saving. */
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

/**
 * Shipped default prices, CNY per million tokens. These are default config
 * values, not fixed behaviour: `config.prices` overrides them by canonical id.
 */
export const DEFAULT_PRICES = {
  'deepseek-flash': {
    off: { hit: 0.02, miss: 1, out: 4 },
    peak: { hit: 0.04, miss: 2, out: 8 },
  },
  'deepseek-v4-pro': {
    off: { hit: 0.15, miss: 4.5, out: 13.5 },
    peak: { hit: 0.3, miss: 9, out: 27 },
  },
}

/**
 * Canonical id used both for pricing and for per-model slices.
 *
 * The Flash line has been published under several names and checkpoint dates
 * (`deepseek-flash`, `deepseek-v4-flash`, `deepseek-v4.1-flash-1017`,
 * `deepseek-v4.1-flash-1214`, display names with spaces). All of them are the
 * same tariff, so collapse them instead of maintaining a list of aliases.
 * Unknown ids pass through, so an unrecognized provider is never priced as
 * DeepSeek just because its name happens to contain a number.
 */
export function canonicalModel(model) {
  if (typeof model !== 'string') return null
  let key = model.trim().toLowerCase().replace(/[._\s:]+/g, '-').replace(/-+/g, '-')
  if (key === '') return null
  // A checkpoint date is a suffix on a DeepSeek id, not a different model.
  if (key.startsWith('deepseek-')) key = key.replace(/-\d{3,4}$/, '')
  if (key === 'deepseek-v4-flash'
    || key === 'deepseek-v4-1-flash'
    || key === 'deepseek-v4-flash-vision-exp'
    || key === 'deepseek-v4-1-flash-vision-exp') return 'deepseek-flash'
  return key
}

/** A configured rate may be zero (a free model with an explicit price). */
function nonNegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

/**
 * Normalize one configured tariff. Both shapes are accepted:
 *   { hit, miss, out }                  — one rate for every window
 *   { off: { … }, peak: { hit, miss, out } }
 * `null` or `false` in `config.prices` removes a default model instead.
 */
function rateRow(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const hasFlat = ['hit', 'miss', 'out'].some(key => Object.prototype.hasOwnProperty.call(value, key))
  if (hasFlat) {
    const flat = rateRowValues(value)
    return flat === null ? null : { off: flat, peak: flat }
  }
  const off = rateRowValues(value.off)
  const peak = rateRowValues(value.peak)
  if (off === null && peak === null) return null
  const zero = { hit: 0, miss: 0, out: 0 }
  return { off: off ?? peak, peak: peak ?? off ?? zero }
}

/** One window's three unit prices; `null` for an absent or malformed row. */
function rateRowValues(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  return {
    hit: nonNegative(raw.hit),
    miss: nonNegative(raw.miss),
    out: nonNegative(raw.out),
  }
}

/**
 * Effective price table: shipped defaults plus `config.prices`, keyed by
 * canonical model id so a dated checkpoint and its base name share one row.
 * Setting a configured key to null/false removes that default. Invalid rows
 * are ignored rather than turning a model into a free one by accident.
 */
export function pricesFrom(config) {
  const prices = new Map(Object.entries(DEFAULT_PRICES))
  const configured = config && config.prices
  if (configured === null || typeof configured !== 'object' || Array.isArray(configured)) return prices
  for (const [key, value] of Object.entries(configured)) {
    const canonical = canonicalModel(key)
    if (canonical === null) continue
    if (value === null || value === false) {
      prices.delete(canonical)
      continue
    }
    const tariff = rateRow(value)
    if (tariff !== null) prices.set(canonical, tariff)
  }
  return prices
}

/** Price map used when a caller has no config at all: the shipped defaults. */
const DEFAULT_PRICE_MAP = pricesFrom({})

/**
 * Provider ids that spend money on DeepSeek's own API key.
 *
 * The harness logs its built-in DeepSeek provider as `deepseek-account`; the
 * short aliases cover profiles that name the same official endpoint
 * differently. Trial/free pools and title-only providers are deliberately
 * absent: usage on them is not API-key spend and must never enter the totals.
 */
export function isDeepSeekApiProvider(provider) {
  if (typeof provider !== 'string') return false
  const key = provider.trim().toLowerCase()
  return key === 'deepseek-account'
    || key === 'deepseek'
    || key === 'deepseek-key'
    || key.startsWith('deepseek-api')
}

/** Accepted values of the `metric` plugin config, with `auto` as the default. */
const METRICS = Object.freeze(['auto', 'cost', 'tokens'])

/** Normalize the browser's first-clause choice; anything unrecognized is auto. */
export function normalizeMetric(value) {
  return METRICS.includes(value) ? value : 'auto'
}

/** Whether this model id has a configured unit price in the effective table. */
export function isPriced(model, prices = DEFAULT_PRICE_MAP) {
  const key = canonicalModel(model)
  return key !== null && prices.has(key)
}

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

/** Tariff one model id is billed at; `null` when the model has no price config. */
export function rateFor(model, prices = DEFAULT_PRICE_MAP) {
  const key = canonicalModel(model)
  return key !== null && prices.has(key) ? prices.get(key) : null
}

/** Cost of one usage sample, in CNY. A model without a unit price costs zero. */
export function priceOf(buckets, peak, model, prices = DEFAULT_PRICE_MAP) {
  const tariff = rateFor(model, prices)
  if (tariff === null) return 0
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

/** Total consumption of a bucket set, the figure shown when cost is unknown. */
export function tokenTotal(buckets) {
  return buckets === null || typeof buckets !== 'object' ? 0
    : positive(buckets.input) + positive(buckets.hit) + positive(buckets.write) + positive(buckets.out)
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
function accumulate(stats, buckets, time, dayStart, peak, model, prices) {
  const cost = priceOf(buckets, peak, model, prices)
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
 * @param prices - effective price map from `pricesFrom(config)`.
 * @returns whole-session totals, per-model totals, cache rates, and context.
 */
export function foldEvents(events, dayStart, prices = DEFAULT_PRICE_MAP) {
  const all = emptyStats()
  /** One accumulator per canonical model id seen in the log. */
  const models = new Map()
  let contextWindow = 0
  /** Durable selection the session will use next (`model/selection`). */
  let planned = null
  /** Provider of that durable selection; paired with `planned`. */
  let plannedProvider = null
  /** Model of the request that is producing messages right now (`request/header`). */
  let requested = null
  /** Provider of the running request; paired with `requested`. */
  let requestedProvider = null

  const statsFor = (model) => {
    const key = canonicalModel(model) ?? 'unknown'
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
      if (typeof data.provider === 'string' && data.provider !== '') plannedProvider = data.provider
      continue
    }
    if (event.type === 'request/header') {
      // Every request records the route it actually runs, so a message is priced
      // with the model of its own request rather than the session's first one.
      const config = event.data && event.data.header ? event.data.header.config : undefined
      if (config && typeof config.model === 'string' && config.model !== '') requested = config.model
      if (config && typeof config.provider === 'string' && config.provider !== '') requestedProvider = config.provider
      continue
    }
    if (event.type === 'request/context') {
      const data = event.data || {}
      if (typeof data.contextWindow === 'number' && data.contextWindow > 0) contextWindow = data.contextWindow
      if (typeof data.model === 'string' && data.model !== '') requested = data.model
      if (typeof data.provider === 'string' && data.provider !== '') requestedProvider = data.provider
      continue
    }
    if (event.type !== 'assistant/message') continue
    const buckets = bucketsOf(event.data ? event.data.usage : undefined)
    if (buckets === null) continue

    // The provider belongs to the request, not to the message: a session that
    // mixes DeepSeek with a free trial pool must not attribute the trial's
    // tokens to our API-key budget. When a log omits the request's provider we
    // fall back to the last durable selection, never to a different provider's
    // sample.
    const provider = requestedProvider ?? plannedProvider
    if (!isDeepSeekApiProvider(provider)) continue

    const time = typeof event.time === 'number' ? event.time : 0
    const model = requested ?? planned
    const peak = isPeak(time)
    accumulate(all, buckets, time, dayStart, peak, model, prices)
    accumulate(statsFor(model), buckets, time, dayStart, peak, model, prices)
  }

  all.model = planned ?? requested
  all.requestModel = requested
  all.provider = plannedProvider ?? requestedProvider

  const slices = {}
  for (const [model, stats] of models) {
    slices[model] = {
      total: stats.total,
      // `today` mirrors the session aggregate's name so a reader never has to
      // know that the fold calls the same number `day`; keep `day` for 0.6.0.
      today: stats.day,
      day: stats.day,
      priced: isPriced(model, prices),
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
    priced: isPriced(all.model, prices),
    tokens: all.tokens,
    dayTokens: all.dayTokens,
    cache: all.cache,
    request: all.request,
    context: { used: all.context.used, window: contextWindow },
    model: all.model,
    requestModel: all.requestModel,
    provider: all.provider,
    models: slices,
  }
}

/** The harness data root, resolved the same way the runtime resolves it. */
export function sessionsRoot() {
  const configured = (process.env.DSH_HOME || '').trim()
  const home = configured === '' ? path.join(os.homedir(), '.dsh') : configured
  return path.join(home, 'sessions')
}

/** Session log names, e.g. `session.v3.jsonl` / `session.v3.jsonl.zstd`. */
const LOG_FILE = /^session\..+\.jsonl(\.zstd)?$/

/**
 * Newest mtime of the session logs in one directory. Re-read on demand: a
 * directory listing cached a moment ago cannot tell us that a live session
 * has written another message since.
 */
export async function newestLogMtime(dir) {
  let files
  try {
    files = await fs.readdir(dir)
  } catch {
    return 0
  }
  let newest = 0
  for (const file of files) {
    if (!LOG_FILE.test(file)) continue
    try {
      const stat = await fs.stat(path.join(dir, file))
      if (stat.mtimeMs > newest) newest = stat.mtimeMs
    } catch {
      // A log that disappears between listing and stat is simply not a candidate.
    }
  }
  return newest
}

/**
 * Session ids whose logs were written on or after `since`, together with the
 * directory so each request can re-stat without walking the tree again.
 * The layout is `<root>/<project>/<session id>/session.v*.jsonl[.zstd]`.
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
      const mtime = await newestLogMtime(dir)
      if (mtime >= since) ids.set(session.name, { id: session.name, dir, mtime })
    }
  }
  return Array.from(ids.values())
}

/**
 * Directory listing cache: it only decides *which* sessions are candidates.
 * Freshness no longer depends on it — buildSummary re-stats every candidate
 * on each request, so a session that keeps writing is picked up on the next
 * poll instead of waiting out this TTL.
 */
const LISTING_TTL_MS = 15_000
let listing = { at: 0, dayStart: 0, entries: [] }

/** Fold cache: unchanged sessions are not replayed on every poll. */
const FOLDS = new Map()
/** Safety net only: a matching mtime is the real freshness signal. */
const FOLD_TTL_MS = 5 * 60_000
const FOLD_LIMIT = 64
/** Folded numbers depend on the price table; drop them when prices change. */
let foldedPricing = null

/**
 * Replay one session at most once per TTL (or whenever its log changed).
 * @param sessionQuery - host session-read service.
 * @param entry - session id plus a freshly stat-ed log mtime.
 * @param dayStart - current Beijing day start; a new day invalidates entries.
 * @param force - skip the cache, used for the live session the bar displays.
 * @param prices - effective price map; a change invalidates the whole cache.
 */
async function foldSession(sessionQuery, entry, dayStart, force, prices) {
  const cached = FOLDS.get(entry.id)
  const fresh = cached !== undefined
    && cached.mtime === entry.mtime
    && cached.dayStart === dayStart
    && Date.now() - cached.at < FOLD_TTL_MS
  if (fresh && !force) return cached.folded
  try {
    const snapshot = await sessionQuery.readSession(entry.id)
    const folded = foldEvents(snapshot.events, dayStart, prices)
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
    priced: folded.priced,
    tokens: folded.tokens,
    dayTokens: folded.dayTokens,
    cache: folded.cache,
    request: folded.request,
    context: folded.context,
    model: folded.model,
    requestModel: folded.requestModel,
    provider: folded.provider,
    models: folded.models,
  }
}

/**
 * Build the snapshot the status bar polls.
 * @param sessionQuery - host session-read service (`ctx.sessionQuery`).
 * @param sessionId - the session currently in view, if any.
 * @param config - plugin config; `metric` picks the first clause's reading,
 *   `prices` holds one unit price per model.
 * @returns today across every session plus the viewed session's own numbers.
 */
export async function buildSummary(sessionQuery, sessionId, config = {}) {
  const now = Date.now()
  const metric = normalizeMetric(config && config.metric)
  const prices = pricesFrom(config)
  const pricing = JSON.stringify(Array.from(prices.entries()).sort(([a], [b]) => a.localeCompare(b)))
  if (pricing !== foldedPricing) {
    FOLDS.clear()
    foldedPricing = pricing
  }
  const dayStart = beijingDayStart(now)
  if (dayStart !== listing.dayStart || now - listing.at >= LISTING_TTL_MS) {
    listing = { at: now, dayStart, entries: await recentSessionIds(dayStart) }
  }
  const recent = listing.entries.slice()
  if (sessionId && !recent.some(entry => entry.id === sessionId)) {
    recent.push({ id: sessionId, dir: null, mtime: now })
  }

  const folded = new Map()
  await mapLimit(recent, 4, async (entry) => {
    // Re-stat on every request. The listing's mtime is up to 15s old, and
    // using it as the fold key used to freeze `today` for the whole window
    // no matter how often the bar polled.
    const mtime = entry.dir === null ? entry.mtime : await newestLogMtime(entry.dir)
    const value = await foldSession(sessionQuery, { id: entry.id, mtime }, dayStart, entry.id === sessionId, prices)
    if (value !== null) folded.set(entry.id, value)
  })

  let today = 0
  /** Today's spend per model, across every session written today. */
  const todayByModel = {}
  /** Same fold as `todayByModel`, in tokens for models without a known price. */
  const todayTokensByModel = {}
  for (const value of folded.values()) {
    today += value.day
    for (const [model, slice] of Object.entries(value.models)) {
      todayByModel[model] = (todayByModel[model] || 0) + slice.day
      const buckets = todayTokensByModel[model] ??= { input: 0, hit: 0, write: 0, out: 0 }
      addTokens(buckets, slice.dayTokens)
    }
  }

  const current = sessionId ? folded.get(sessionId) : undefined
  return {
    now,
    dayStart,
    metric,
    prices: Array.from(prices.keys()).sort(),
    today,
    todayByModel,
    todayTokensByModel,
    sessions: folded.size,
    session: current === undefined ? null : toWire(current),
  }
}
