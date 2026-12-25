/**
 * Browser half of the DeepSeek V4.1 Flash usage bar.
 *
 * Only while the session's selected model is DeepSeek V4.1 Flash does this
 * plugin take over the composer dock with its own status bar:
 *
 *   OFFPEAK  CACHE HIT: session 97.4% last ask 100%    COST: today ¥0.47 session ¥0.69    CONTEXT: 9.2% 1M
 *
 * On any other model the component renders nothing and the harness's original
 * activity/usage pills stay visible. The leading badge marks the current
 * DeepSeek tariff window: green off-peak, red peak. The line otherwise prints
 * figures only. The model it is counting is already named a
 * few pixels above by the composer's own seat, so repeating it here was noise;
 * the whole line is the button instead. Clicking it opens the same per-session
 * model catalogue that seat uses, so picking `deepseek-v4-pro` really switches
 * the session. A small `all` marker appears when the bar is summing every model
 * the session has run. The line carries no arrow of its own: it is a caption
 * first, and the pointer shape is the hint that it opens something.
 *
 * Emphasis is typographic, not decorative: a group opens with a semibold head
 * and a pale colon, each figure is 13px semibold on the primary text tone while
 * the word before it and the unit after it stay 11px and pale. So `97.4%`
 * reads before `session`, and the sentence structure carries the rest.
 * Punctuation is tinted with the pale tone too, so the commas and periods
 * separate the phrases without competing with the numbers.
 *
 * The text is one block — `groupsOf` plus SEP_ITEM / SEP_GROUP, both marked
 * `usage: the line` — so it can be re-cut without touching the folding, the
 * service wiring or the menu.
 *
 * The bar is capped to the input card's width, so the sidebars keep their full
 * height and the line reads as a caption under the box. Nothing else opens on
 * click. While our bar is present, the dock's own occupants (activity pill,
 * context meter, usage pill) are hidden instead of stacked on top of it; when
 * it is absent the hiding CSS switches off and they come back. Numbers come
 * from the Host route `/api/usage/summary`; the bar only formats them.
 */
window.__ModuleLoader__.load({
  id: '@local/usage-deepseek-v4-1-flash',
  factory(require) {
    const React = require('react')
    const { useState, useEffect } = React
    const h = React.createElement
    const NS = 'usage'
    const SUMMARY_PATH = 'api/usage/summary'

    /**
     * One wall-clock polling chain drives every read. A tick may be pulled
     * forward by a session-store change or by the tab becoming visible again,
     * but there is never a second chain: the old visibility handler called
     * load() on top of the already-pending timer, so every background round
     * trip left another loop running in parallel.
     *
     * The cadence follows the data rather than a fixed clock. While the
     * snapshot is changing (a request streaming, a model switch) it reads
     * every ACTIVE_MS; once it settles it backs off. A failing Host backs off
     * on its own so an unavailable route is not hit every few seconds.
     */
    const POLL_ACTIVE_MS = 5_000
    const POLL_IDLE_MS = 15_000
    const POLL_QUIET_MS = 60_000
    /** How long a changed snapshot keeps the bar in its fast cadence. */
    const SETTLE_MS = 30_000
    /** Session-store events are merged into at most one read per this gap. */
    const EVENT_MIN_GAP_MS = 1_000
    const FAIL_BACKOFF_MAX_MS = 120_000

    const en = {
      'meta.title': 'usage_deepseek_v4_1_flash',
      'meta.description': 'When the session model is DeepSeek V4.1 Flash, replaces the composer statistics row with one status line: cache hit, DeepSeek API-key cost and context occupancy, plus a peak/off-peak badge. Other models keep the harness default row.',
      'bar.label': 'usage',
      'bar.loading': 'usage: loading…',
      'bar.error': 'usage: unavailable',
      'bar.cacheHit': 'cache hit',
      'bar.cost': 'cost',
      'bar.tokens': 'tokens',
      'bar.context': 'context',
      'bar.session': 'session',
      'bar.sess': 'session',
      'bar.lastDialog': 'last ask',
      'bar.today': 'today',
      'bar.sessionToday': 'session today',
      'bar.pick': 'Switch model',
      'bar.pickError': 'Could not switch the model',
      'bar.allBadge': 'all',
      'bar.allModels': 'All models in this session',
      'bar.allTitle': 'Every model this session has run',
      'bar.offpeak': 'offpeak',
      'bar.peak': 'peak',
      'bar.offpeakTitle': 'DeepSeek off-peak rates (Beijing time, weekday 09-12 / 14-18 is peak)',
      'bar.peakTitle': 'DeepSeek peak rates (Beijing time, weekday 09-12 / 14-18)',
    }

    /**
     * The bar's own marks stay in English in both languages: it is a dense
     * one-line readout, and `cache hit` / `last ask` / `session` are shorter
     * and steadier than their translated forms sitting inside one sentence.
     */
    const zh = {
      'meta.title': 'DeepSeek V4.1 Flash 用量',
      'meta.description': '仅当会话模型为 DeepSeek V4.1 Flash 时，用一行状态栏取代输入框下方的统计行：缓存命中、DeepSeek API key 花费、上下文占用，并带峰谷时段标签。其他模型保留 Harness 原有统计行。',
      'bar.label': '用量',
      'bar.loading': 'usage：加载中…',
      'bar.error': 'usage：不可用',
      'bar.cacheHit': 'cache hit',
      'bar.cost': 'cost',
      'bar.tokens': 'tokens',
      'bar.context': 'context',
      'bar.session': 'session',
      'bar.sess': 'session',
      'bar.lastDialog': 'last ask',
      'bar.today': 'today',
      'bar.sessionToday': 'session today',
      'bar.pick': '切换模型',
      'bar.pickError': '切换模型失败',
      'bar.allBadge': '全部',
      'bar.allModels': '本次会话全部模型',
      'bar.allTitle': '本会话已跑过的所有模型的合计',
      'bar.offpeak': 'offpeak',
      'bar.peak': 'peak',
      'bar.offpeakTitle': 'DeepSeek 平峰价（北京时间，工作日 09-12 / 14-18 为高峰）',
      'bar.peakTitle': 'DeepSeek 高峰价（北京时间，工作日 09-12 / 14-18）',
    }

    /* ══ usage: the line ════════════════════════════════════════════════════
     *
     * Every string in the status bar is produced here. Restyling the text means
     * editing this block; nothing below reads the layout.
     *
     * The line reads as one sentence. Groups are clauses, joined by SEP_GROUP,
     * and each clause opens with a head and a pale colon:
     *
     *     OFFPEAK  CACHE HIT: session 97.4% last ask 100%    COST: today ¥0.47 session ¥0.69    CONTEXT: 9.2% 1M
     *
     * The line opens with a tariff badge — `OFFPEAK` in green, `PEAK` in red —
     * for the current DeepSeek billing window. A group is
     *
     *     { key, label, items: [[word, value, unit?], …] }
     *
     * `label` is the clause head (`cache hit`; the stylesheet sets it in caps),
     * followed by a pale colon, `word` the pale word in front of a figure
     * (`session`), `value` the 13px/600 figure itself, and the optional `unit`
     * trails it (`1M`, kept pale — it is a capacity, not a reading). Items are
     * joined by SEP_ITEM. All three clauses are always printed: a fresh session
     * reads zeros (`0%`, bare `0`) and its window capacity instead of losing heads.
     *
     * Values arrive already formatted: `money` keeps up to two decimals,
     * `percent` up to one, and neither prints a zero fraction, so 2.80 reads
     * `2.8` and 90.0 reads `90`.
     *
     * Quick edits:
     *   - drop a figure        → delete its line, or comment it out
     *   - reorder clauses      → move the `groups.push(…)` block
     *   - rename a word        → the `bar.*` entries in `en` / `zh` above
     *   - change punctuation   → SEP_ITEM / SEP_GROUP / COLON right below
     *   - change type/colour   → `.u-group` / `.u-label` / `.u-value` /
     *                            `.u-unit` / `.u-punct` in BAR_STYLE
     *
     * `r` carries: t, cacheSess, cacheRatio, cacheReq, todayCost, sessionToday,
     * tokensMode, todayTokens, sessionTokens, sessionTodayTokens, stats,
     * contextPercent, window. All readings are numeric and zero when empty;
     * `cacheRatio` alone stays `null` until a real ratio exists, so an empty
     * session's zeros are not graded as a failure.
     */

    /** Between items inside one clause. */
    const SEP_ITEM = ' '

    /** Between clauses: two word-gaps (four spaces), since nothing else
        marks the boundary. The COST clause in the middle gets the same breathing
        room on both sides. */
    const SEP_GROUP = '    '

    /** After a clause head. Tinted pale, like the other punctuation. */
    const COLON = ': '

    /** Between the `all` marker and the first clause. */
    const SCOPE_GAP = '  '

    /** Between the leading tariff badge and whatever follows it. */
    const BADGE_GAP = '  '

    /**
     * The current DeepSeek tariff window, mirrored from the Host's `isPeak`
     * in lib/summary.js (a browser bundle cannot import that Node module).
     * Beijing weekdays 09:00-12:00 and 14:00-18:00 are peak; weekends and the
     * rest of the day are off-peak. The badge reads the wall clock now, not
     * the mix of windows already billed today.
     */
    function isPeakNow() {
      const beijing = new Date(Date.now() + 8 * 60 * 60 * 1000)
      const day = beijing.getUTCDay()
      if (day === 0 || day === 6) return false
      const hour = beijing.getUTCHours() + beijing.getUTCMinutes() / 60
      return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18)
    }

    function groupsOf(r) {
      const groups = []

      // First clause, cache hit: the session average first, then the last ask
      // on its own, because a cold request hides behind a warm average. Both
      // figures are always printed — a session that has not asked yet reads
      // `0%` twice rather than dropping the clause. With no data behind the
      // zero the clause stays neutral (`cacheRatio === null`), not graded as a
      // failure.
      groups.push({
        key: 'cache',
        label: r.t('bar.cacheHit'),
        tone: cacheTone(r.cacheRatio),
        items: [
          [r.t('bar.session'), percent(r.cacheSess)],
          [r.t('bar.lastDialog'), percent(r.cacheReq)],
        ],
      })

      // Second clause: money for a model with a configured unit price, token
      // volume for one without (or for every model when config says `tokens`). Same
      // three scopes either way — today across the app, this session, and this
      // session today — so the clause never changes shape on a model switch.
      // Both read as quantities, so they share the money palette, not a grade.
      const spend = []
      if (r.todayCost !== null) {
        if (r.tokensMode) {
          spend.push([r.t('bar.today'), tokenFigure(r.todayTokens)])
          if (r.stats !== null) {
            spend.push([r.t('bar.sess'), tokenFigure(r.sessionTokens)])
            spend.push([r.t('bar.sessionToday'), tokenFigure(r.sessionTodayTokens)])
          }
        } else {
          spend.push([r.t('bar.today'), money(r.todayCost)])
          if (r.stats !== null) {
            spend.push([r.t('bar.sess'), money(r.stats.total)])
            spend.push([r.t('bar.sessionToday'), money(r.sessionToday)])
          }
        }
      }
      if (spend.length > 0) {
        groups.push({
          key: r.tokensMode ? 'tokens' : 'cost',
          label: r.t(r.tokensMode ? 'bar.tokens' : 'bar.cost'),
          tone: 'cost',
          items: spend,
        })
      }

      // Context occupancy against this model's window, the capacity right
      // after the figure: `9.2% 1M`. Both are constants of the line: a fresh
      // session reads `0%` and still prints the capacity.
      groups.push({
        key: 'context',
        label: r.t('bar.context'),
        tone: contextTone(r.contextPercent),
        items: [['', percent(r.contextPercent), r.window]],
      })

      return groups
    }

    /* ══ end usage: the line ═══════════════════════════════════════════════ */

    /** Host context, captured once so the bar can reach client services. */
    let hostContext = null

    /** The session the main panel currently shows, mirroring the document title rule. */
    function selectActiveSession(state) {
      const byId = state && state.byId ? state.byId : null
      if (byId === null) return undefined
      for (const key in byId) {
        const item = byId[key]
        if (item && item.retainedBy && item.retainedBy.mainView > 0) return item.id
      }
      return undefined
    }

    /**
     * A period's cost. The Host reports a plain number; an older Host in the
     * same process (or a cached bundle from before 0.2.2) may still send the
     * three-column object, which is summed here rather than read as zero.
     */
    function figure(value) {
      if (typeof value === 'number' && Number.isFinite(value)) return value
      if (value !== null && typeof value === 'object') {
        const sum = Number(value.api || 0) + Number(value.dist || 0)
        return Number.isFinite(sum) ? sum : 0
      }
      return 0
    }

    /**
     * A figure with at most `places` decimals, and never a decimal that says
     * nothing: 97.42 → 97.4, 97.5 → 97.5, 97 → 97, 2.80 → 2.8, 0.00 → 0.
     */
    function trim(value, places) {
      const text = figure(value).toFixed(places)
      if (!text.includes('.')) return text
      return text.replace(/0+$/, '').replace(/\.$/, '')
    }

    /**
     * Money keeps up to two decimals and carries the ¥ symbol only on a
     * non-zero figure: a fresh or free period reads a bare `0`, not `¥0`.
     * `0`, `¥0.22`, `¥1.68`, `¥2.8`.
     */
    function money(value) {
      const text = trim(value, 2)
      return text === '0' ? text : `¥${text}`
    }

    /** Percentages keep up to one: `97.4%`, `100%`, `9.2%`, `74%`. */
    function percent(value) {
      return `${trim(value, 1)}%`
    }

    /**
     * Cache hit reads as a grade: 80% and up is working, 50% and up is worth a
     * look, below that most of the prompt is being paid for twice.
     */
    function cacheTone(ratio) {
      if (ratio === null) return null
      if (ratio >= 0.8) return 'good'
      if (ratio >= 0.5) return 'warn'
      return 'bad'
    }

    /**
     * Context is the reverse reading: a window that is 85% full leaves no room
     * for the next turn, so the colour warns as the figure climbs.
     */
    function contextTone(value) {
      if (value === null) return null
      if (value > 80) return 'bad'
      if (value > 50) return 'warn'
      return 'good'
    }

    /** One-decimal cache hit, as a number; a partial hit never reads as 100. */
    function hitPercent(read, prompt) {
      if (!(prompt > 0)) return 0
      const rounded = Math.round((read / prompt) * 1000) / 10
      return rounded >= 100 ? 99.9 : rounded
    }

    /** Last-request cache hit is shown as a whole percent. */
    function requestPercent(read, prompt) {
      if (!(prompt > 0)) return 0
      return Math.min(100, Math.round((read / prompt) * 100))
    }

    /**
     * Window capacity printed before the first request lands. `request/context`
     * records the real figure in the session log, but a brand-new session has
     * no such event yet; the line keeps this constant rather than dropping the
     * `CONTEXT` clause. DeepSeek's published 1M window. A per-model catalogue value
     * replaces it once `contextWindow` is wired through the model directory.
     */
    const DEFAULT_CONTEXT_WINDOW = 1_048_576

    function compactTokens(value) {
      if (!(value > 0)) return null
      // Capacities are quoted in decimal ("200K"), but vendor windows are often
      // binary magnitudes (128K = 131072, 1M = 1048576). Use the binary base
      // only when it divides exactly, so both read the way the model is named:
      // 131072 -> 128K, 1048576 -> 1M, 200000 -> 200K.
      const binary = value % 1024 === 0
      const K = binary ? 1024 : 1_000
      const M = binary ? 1024 * 1024 : 1_000_000
      if (value >= M) {
        const scaled = value / M
        return `${Number.isInteger(scaled) ? scaled : Math.round(scaled * 10) / 10}M`
      }
      if (value >= K) {
        const scaled = value / K
        return `${Number.isInteger(scaled) ? scaled : Math.round(scaled * 10) / 10}K`
      }
      return String(Math.round(value))
    }

    /** Sum of a Host bucket set, used for both display and change detection. */
    function bucketTotal(buckets) {
      if (!buckets || typeof buckets !== 'object') return 0
      return figure(buckets.input) + figure(buckets.hit)
        + figure(buckets.write) + figure(buckets.out)
    }

    /** Token consumption at the clause's width: `0`, `9.8K`, `1.2M`. */
    function tokenFigure(value) {
      return compactTokens(figure(value)) || '0'
    }

    /**
     * Same canonical id as the host's pricing fold, duplicated here because the
     * browser bundle cannot import the Node-only host module. Checkpoint dates
     * and display-name spellings of one release collapse to the same key, so a
     * session priced under `deepseek-v4.1-flash-1214` still matches the seat's
     * `deepseek-flash` selection. Unknown ids pass through untouched.
     */
    const canonicalModel = (model) => {
      if (typeof model !== 'string') return null
      let key = model.trim().toLowerCase().replace(/[._\s:]+/g, '-').replace(/-+/g, '-')
      if (key === '') return null
      if (key.startsWith('deepseek-')) key = key.replace(/-\d{3,4}$/, '')
      if (key === 'deepseek-v4-flash'
        || key === 'deepseek-v4-1-flash'
        || key === 'deepseek-v4-flash-vision-exp'
        || key === 'deepseek-v4-1-flash-vision-exp') return 'deepseek-flash'
      return key
    }

    /**
     * The browser-side twin of the Host's provider test. Only DeepSeek's own
     * API-key provider is our spend; trial/free pools and title-only models
     * never show a cost on this bar.
     */
    const isDeepSeekApiProvider = (provider) => {
      if (typeof provider !== 'string') return false
      const key = provider.trim().toLowerCase()
      return key === 'deepseek-account'
        || key === 'deepseek'
        || key === 'deepseek-key'
        || key.startsWith('deepseek-api')
    }

    /**
     * Whether the line belongs on screen. It is ours only when the session's
     * selected model is DeepSeek V4.1 Flash (any checkpoint spelling) on the
     * API-key provider; every other selection keeps the harness's own row.
     */
    const isFlashOnApiKey = (selection, session) => {
      const chosen = selection === null || selection === undefined ? null : selection
      const current = session === null || session === undefined ? null : session
      const head = chosen ?? current
      if (head === null || typeof head !== 'object') return false
      // A live selection without a provider falls back to the Host's last
      // logged provider; an explicit provider (including a different one)
      // always wins.
      const provider = head.provider === undefined && chosen === null && current !== null
        ? current.provider
        : head.provider
      if (provider && !isDeepSeekApiProvider(provider)) return false
      return canonicalModel(head.model) === 'deepseek-flash'
    }

    /** Read-out for a model the session has not spent anything on yet. */
    const EMPTY_STATS = {
      total: 0,
      today: 0,
      cache: { read: 0, prompt: 0 },
      request: null,
      context: { used: 0, window: 0 },
    }

    /**
     * One model's slice, matching by canonical id so logs that name the same
     * release differently (`deepseek-v4.1-flash-1214` vs `deepseek-flash`)
     * share one set of numbers. A model with no spend of its own reads as zeros
     * rather than borrowing the session total.
     */
    function sliceOf(models, model) {
      if (model === null) return EMPTY_STATS
      const wanted = canonicalModel(model) || model
      if (models[wanted] !== undefined) return models[wanted]
      for (const [key, slice] of Object.entries(models)) {
        if (canonicalModel(key) === wanted) return slice
      }
      return EMPTY_STATS
    }

    /** Today's spend of one model across every session, matching ids like `sliceOf`. */
    function todayOf(byModel, model) {
      if (model === null) return 0
      const wanted = canonicalModel(model) || model
      if (byModel[wanted] !== undefined) return byModel[wanted]
      for (const [key, value] of Object.entries(byModel)) {
        if (canonicalModel(key) === wanted) return value
      }
      return 0
    }

    /**
     * Whether one model has a configured unit price. The Host sends the
     * canonical keys of `config.prices` as the source of truth; the per-slice
     * `priced` flag is only a fallback for older Hosts that omit that list.
     */
    function pricedOf(models, model, prices) {
      if (model === null) return true
      const wanted = canonicalModel(model) || model
      if (Array.isArray(prices)) return prices.includes(wanted)
      if (models === undefined || models === null) return true
      if (models[wanted] !== undefined) return models[wanted].priced !== false
      for (const [key, slice] of Object.entries(models)) {
        if (canonicalModel(key) === wanted) return slice.priced !== false
      }
      return true
    }

    /** Today's token buckets of one model across every session, canonical-id aware. */
    function todayTokensOf(byModel, model) {
      const empty = { input: 0, hit: 0, write: 0, out: 0 }
      if (model === null || !byModel) return empty
      const wanted = canonicalModel(model) || model
      if (byModel[wanted] !== undefined) return byModel[wanted]
      for (const [key, buckets] of Object.entries(byModel)) {
        if (canonicalModel(key) === wanted) return buckets
      }
      return empty
    }

    /** The client service that owns per-session model selection, when present. */
    function directoriesOf() {
      if (hostContext === null) return null
      try {
        return hostContext.get('modelDirectories') || null
      } catch {
        return null
      }
    }

    /**
     * A cheap, stable digest of everything the bar prints. `now` and
     * `dayStart` change on every response by construction, so they are left
     * out; every displayed figure is in. Two identical snapshots mean the
     * session is idle and the chain can stretch out.
     */
    function fingerprint(body) {
      const s = body && body.session
      return [
        body && body.today,
        body && body.sessions,
        body && body.metric,
        body && body.prices && body.prices.join(','),
        Object.keys((body && body.todayByModel) || {}).length,
        s && s.total,
        s && s.today,
        s && s.priced,
        s && s.model,
        s && s.cache && s.cache.read,
        s && s.cache && s.cache.prompt,
        s && s.request && s.request.read,
        s && s.request && s.request.prompt,
        s && s.context && s.context.used,
        s && s.context && s.context.window,
        s && bucketTotal(s.tokens),
        s && bucketTotal(s.dayTokens),
      ].join('|')
    }

    function useSummary(sessionId, activityKey) {
      const [snapshot, setSnapshot] = useState(null)
      const [failed, setFailed] = useState(false)
      /** The scheduler installed by the effect below, for the activity effect. */
      const refreshRef = React.useRef(null)
      const seenActivity = React.useRef(activityKey)

      useEffect(() => {
        let alive = true
        let timer = null
        let inFlight = false
        let pending = false
        let lastStart = 0
        let lastEvent = 0
        let lastChange = Date.now()
        let failures = 0
        let digest = null

        const clear = () => {
          if (timer !== null) clearTimeout(timer)
          timer = null
        }

        /** Wall-clock interval for the next tick, given the current state. */
        const cadence = () => {
          if (failures > 0) {
            return Math.min(POLL_IDLE_MS * 2 ** (failures - 1), FAIL_BACKOFF_MAX_MS)
          }
          const quiet = Date.now() - lastChange
          if (quiet < SETTLE_MS) return POLL_ACTIVE_MS
          return quiet < SETTLE_MS * 4 ? POLL_IDLE_MS : POLL_QUIET_MS
        }

        /** The single entry point for queueing a read. Never starts a chain. */
        const schedule = (delay) => {
          if (!alive || inFlight || document.visibilityState === 'hidden') {
            pending = true
            return
          }
          clear()
          timer = setTimeout(run, Math.max(0, delay))
        }

        const run = async () => {
          clear()
          if (!alive) return
          if (document.visibilityState === 'hidden' || inFlight) {
            pending = true
            return
          }
          inFlight = true
          lastStart = Date.now()
          try {
            const url = new URL(SUMMARY_PATH, document.baseURI)
            if (sessionId) url.searchParams.set('session', sessionId)
            const response = await fetch(url.href, {
              credentials: 'same-origin',
              headers: { accept: 'application/json' },
            })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const body = await response.json()
            if (!alive) return
            const next = fingerprint(body)
            if (next !== digest) {
              digest = next
              lastChange = Date.now()
            }
            setSnapshot(body)
            setFailed(false)
            failures = 0
          } catch {
            if (alive) {
              setFailed(true)
              failures += 1
            }
          } finally {
            inFlight = false
            if (!alive) return
            if (document.visibilityState === 'hidden') {
              pending = true
              return
            }
            // A tick requested during the fetch runs now; otherwise the next
            // one lands on the wall clock, not "N ms after the last one ended".
            const wait = pending ? 0 : Math.max(0, cadence() - (Date.now() - lastStart))
            pending = false
            schedule(wait)
          }
        }

        /** Pull the next tick forward, throttled so a streaming session cannot
         *  turn one event per chunk into one request per chunk. */
        const requestRefresh = () => {
          if (!alive) return
          const now = Date.now()
          if (now - lastEvent < EVENT_MIN_GAP_MS) return
          lastEvent = now
          pending = false
          schedule(0)
        }
        refreshRef.current = requestRefresh

        const onVisible = () => {
          if (document.visibilityState !== 'visible') {
            // No timers and no requests while hidden.
            clear()
            pending = true
            return
          }
          // Same chain, pulled forward — never a second load() loop. This is
          // a one-off, so it bypasses the event throttle: otherwise returning
          // to the foreground could leave the chain idle until the next store
          // change. Reset the throttle baseline while we are here.
          lastEvent = Date.now()
          pending = false
          schedule(0)
        }

        run()
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          alive = false
          clear()
          if (refreshRef.current === requestRefresh) refreshRef.current = null
          document.removeEventListener('visibilitychange', onVisible)
        }
      }, [sessionId])

      // The session store is the closest thing to a "usage happened" signal
      // the client exposes: a change to the viewed session's record means a
      // message, a token count or a model selection just landed. A mutable
      // store that keeps the same object reference simply falls through to
      // the adaptive cadence above, so this is an accelerator, not a crutch.
      useEffect(() => {
        if (seenActivity.current === activityKey) return
        seenActivity.current = activityKey
        if (refreshRef.current) refreshRef.current()
      }, [activityKey])

      return { snapshot, failed }
    }

    /**
     * Live model selection for the viewed session, read from the same store the
     * composer's own seat subscribes to. `null` keeps the bar read-only when the
     * service is absent or the session has no binding yet.
     */
    function useModelDirectory(sessionId) {
      const [catalog, setCatalog] = useState(null)
      useEffect(() => {
        setCatalog(null)
        if (!sessionId) return
        const directories = directoriesOf()
        if (directories === null) return
        let directory = null
        try {
          directory = directories.directoryFor(sessionId)
        } catch {
          return
        }
        const sync = () => setCatalog(directory.store.getSnapshot())
        sync()
        const stop = directory.store.subscribe(sync)
        directory.load().catch(() => {})
        return stop
      }, [sessionId])
      return catalog
    }

    /**
     * One clause: a caps head, a pale colon, then `word value unit` items in
     * their own spans. `CACHE HIT: session 94.0% last ask 100%` — the figure
     * is 13px and near-black, the words around it are 11px and pale, so the
     * clause reads around the numbers.
     */
    function Segment(props) {
      const nodes = [
        h('span', { key: 'head', className: 'u-group' }, props.label),
        h('span', { key: 'colon', className: 'u-punct' }, COLON),
      ]
      props.items.forEach((item, index) => {
        if (index > 0) nodes.push(h('span', { key: `sep-${index}`, className: 'u-space' }, SEP_ITEM))
        if (item[0]) nodes.push(h('span', { key: `word-${index}`, className: 'u-label' }, `${item[0]} `))
        nodes.push(h('span', { key: `value-${index}`, className: 'u-value' }, item[1]))
        // A unit that opens with punctuation (`9.2%,1M`) sits tight against
        // the figure; anything else is a word and gets a space.
        if (item[2]) {
          const unit = /^[,.;:)\]]/.test(item[2]) ? item[2] : ` ${item[2]}`
          nodes.push(h('span', { key: `unit-${index}`, className: 'u-unit' }, unit))
        }
      })
      return h('span', { className: 'u-seg', 'data-tone': props.tone || null }, nodes)
    }

    /**
     * The model list: one pinned row for the whole session, then the catalogue
     * grouped by provider, with the live selection marked.
     */
    function ModelMenu(props) {
      const rows = []
      rows.push(h('button', {
        key: 'all',
        type: 'button',
        'data-usage-all': '1',
        'data-current': props.allSelected ? '1' : '0',
        title: props.allTitle,
        onClick: props.onAll,
      },
        h('span', { 'data-usage-check': '1' }, props.allSelected ? '✓' : ''),
        h('span', null, props.allLabel),
      ))
      rows.push(h('div', { key: 'all-rule', 'data-usage-rule': '1' }))
      for (const group of props.groups) {
        if (group.models.length === 0) continue
        rows.push(h('div', { key: `group-${group.id}`, 'data-usage-group': '1' }, group.name))
        for (const model of group.models) {
          const current = !props.allSelected
            && props.current !== null
            && props.current.provider === group.id
            && props.current.model === model.id
          rows.push(h('button', {
            key: `model-${group.id}-${model.id}`,
            type: 'button',
            'data-usage-model': '1',
            'data-current': current ? '1' : '0',
            disabled: props.busy,
            title: model.description,
            onClick: () => props.onPick(group.id, model.id),
          },
            h('span', { 'data-usage-check': '1' }, current ? '✓' : ''),
            h('span', null, model.name),
          ))
        }
      }
      return h('div', { 'data-usage-menu': '1', role: 'menu' },
        props.error === null ? null : h('div', { 'data-usage-error': '1' }, props.error),
        rows,
      )
    }

    function StatusBar(props) {
      const t = props.t || ((key) => en[key] || key)
      const useSessions = typeof props.useSessions === 'function' ? props.useSessions : () => undefined
      const sessionId = useSessions(selectActiveSession)
      // Any change to the viewed session's record is our "usage happened"
      // signal: a message, a token count or a model switch just landed.
      // Immutable stores hand us a new object on each update; mutable ones
      // simply leave the adaptive polling cadence in charge.
      const activityKey = useSessions((state) => (
        sessionId && state && state.byId ? state.byId[sessionId] : undefined
      ))
      const { snapshot, failed } = useSummary(sessionId, activityKey)
      const catalog = useModelDirectory(sessionId)

      const [menuOpen, setMenuOpen] = useState(false)
      const [switching, setSwitching] = useState(false)
      const [switchError, setSwitchError] = useState(null)
      /** `follow` reads the model the session is on; `all` reads every model it ran. */
      const [scope, setScope] = useState('follow')

      const session = snapshot ? snapshot.session : null
      const selection = catalog === null ? null : catalog.current
      const headModel = selection !== null ? selection.model : (session === null ? null : session.model)
      const everything = scope === 'all'
      // One model's own slice by default, so a switch starts its own budget at
      // zero instead of inheriting the previous model's numbers.
      const stats = session === null
        ? null
        // A Host from before per-model slices only has the session aggregate.
        : everything || headModel === null || !session.models
          ? session
          : sliceOf(session.models, headModel)
      // Wire slices name today's spend `day` (0.6.0) and `today` (0.6.2); the
      // session aggregate has always called it `today`. Reading only one name
      // made every model view report `session today 0`.
      const sessionToday = stats === null
        ? 0
        : stats.today !== undefined
          ? stats.today
          : stats.day !== undefined
            ? stats.day
            : 0
      const todayCost = snapshot === null
        ? null
        : everything || headModel === null || snapshot.todayByModel === undefined
          ? snapshot.today
          : todayOf(snapshot.todayByModel, headModel)

      // A brand-new session has no cache reads and no request context yet.
      // Every reading still resolves to a number (zero), so all three clauses
      // stay on the line; only `cacheRatio` stays null to keep an empty zero
      // out of the green/yellow/red grading.
      const cacheRatio = stats && stats.cache.prompt > 0 ? stats.cache.read / stats.cache.prompt : null
      const cacheSess = stats ? hitPercent(stats.cache.read, stats.cache.prompt) : 0
      const cacheReq = stats && stats.request ? requestPercent(stats.request.read, stats.request.prompt) : 0
      // The log records a window per `request/context`; before the first one
      // the line prints the published constant so the capacity never goes away.
      const contextWindow = stats && stats.context.window > 0
        ? stats.context.window
        : DEFAULT_CONTEXT_WINDOW
      const contextUsed = stats ? stats.context.used : 0
      // One decimal: two models at nearly the same prompt length must not read
      // as the same number. Clamped at 100, which is the only value shown whole.
      const contextPercent = Math.min(100, Math.round((contextUsed / contextWindow) * 1000) / 10)

      // `auto` reads money only when the model has a configured unit price;
      // the explicit settings override that choice either way.
      const metric = snapshot !== null && (snapshot.metric === 'tokens' || snapshot.metric === 'cost')
        ? snapshot.metric
        : 'auto'
      // Canonical ids with a price, supplied by the Host from `config.prices`.
      const pricedModels = snapshot && Array.isArray(snapshot.prices) ? snapshot.prices : null
      const anyPriced = pricedModels === null ? true : pricedModels.length > 0
      const priced = session === null
        ? anyPriced
        : everything
          ? Object.keys(session.models || {}).length > 0
            ? Object.values(session.models).every(slice => slice.priced !== false)
            : anyPriced
          : pricedOf(session.models, headModel, pricedModels)
      const tokensMode = metric === 'tokens' || (metric !== 'cost' && !priced)
      const todayTokens = everything
        ? (snapshot && snapshot.todayTokensByModel
          ? Object.values(snapshot.todayTokensByModel).reduce((sum, buckets) => sum + bucketTotal(buckets), 0)
          : 0)
        : bucketTotal(todayTokensOf(snapshot && snapshot.todayTokensByModel, headModel))

      // The line is composed in `groupsOf` above; this only hands it a reading.
      const groups = groupsOf({
        t,
        cacheSess,
        cacheRatio,
        cacheReq,
        todayCost,
        // Read only by the commented `session today` figure in `groupsOf`.
        sessionToday,
        tokensMode,
        todayTokens,
        sessionTokens: bucketTotal(stats && stats.tokens),
        sessionTodayTokens: bucketTotal(stats && stats.dayTokens),
        stats,
        contextPercent,
        window: compactTokens(contextWindow) || '—',
      })

      const pickable = catalog !== null && catalog.groups.some((group) => group.models.length > 0)

      const pick = async (provider, model) => {
        // Picking the model the session already runs is a view change, not a switch.
        if (!everything && selection !== null && selection.provider === provider && selection.model === model) {
          setScope('follow')
          setMenuOpen(false)
          return
        }
        const directories = directoriesOf()
        if (directories === null) return
        setSwitching(true)
        setSwitchError(null)
        try {
          const directory = directories.directoryFor(sessionId)
          const result = await directory.select({ provider, model })
          if (result && result.ok === false) {
            throw new Error(result.error && result.error.message ? result.error.message : t('bar.pickError'))
          }
          setScope('follow')
          setMenuOpen(false)
        } catch (error) {
          setSwitchError(error instanceof Error ? error.message : String(error))
        } finally {
          setSwitching(false)
        }
      }

      const showAll = () => {
        setSwitchError(null)
        setScope('all')
        setMenuOpen(false)
      }

      useEffect(() => {
        if (!menuOpen) return
        const onPointer = (event) => {
          const target = event.target
          if (target && typeof target.closest === 'function' && target.closest('[data-usage-bar]') !== null) return
          setMenuOpen(false)
        }
        const onKey = (event) => { if (event.key === 'Escape') setMenuOpen(false) }
        document.addEventListener('mousedown', onPointer, true)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onPointer, true)
          document.removeEventListener('keydown', onKey)
        }
      }, [menuOpen])

      // All hooks are registered above; from here the component may bow out.
      // On any other model we render no bar at all, so the CSS below stops
      // hiding the harness's own dock pills and the original row comes back.
      if (!isFlashOnApiKey(selection, session)) return null

      const status = snapshot === null
        ? t(failed ? 'bar.error' : 'bar.loading')
        : null

      const nodes = []
      if (status === null) {
        // Tariff badge at the line's head: green off-peak, red peak. Unlike
        // the figures it marks the current window, not a cumulative reading.
        const peak = isPeakNow()
        const tariff = peak ? 'peak' : 'offpeak'
        nodes.push(h('span', {
          key: 'tariff',
          className: 'u-tariff',
          'data-tone': tariff,
          title: t(peak ? 'bar.peakTitle' : 'bar.offpeakTitle'),
        }, t(`bar.${tariff}`)))
        nodes.push(h('span', { key: 'gap-tariff', className: 'u-gap' }, BADGE_GAP))

        // Scope marker, only in the view that needs one: while the bar follows
        // the session model the figures are self-evident, but summing every
        // model would otherwise look like a silent third mode.
        if (everything) {
          nodes.push(h('span', {
            key: 'scope',
            className: 'u-scope',
            title: t('bar.allTitle'),
          }, t('bar.allBadge')))
          nodes.push(h('span', { key: 'gap-scope', className: 'u-gap' }, SCOPE_GAP))
        }
        groups.forEach((group, index) => {
          // The period belongs to the clause it closes, so it is tinted like
          // the rest of the punctuation rather than the figure before it.
          if (index > 0) nodes.push(h('span', { key: `gap-${group.key}`, className: 'u-punct' }, SEP_GROUP))
          nodes.push(h(Segment, {
            key: group.key,
            label: group.label,
            tone: group.tone,
            items: group.items,
          }))
        })
      } else {
        nodes.push(h('span', { key: 'status', className: 'u-status' }, status))
      }

      const lineProps = {
        type: 'button',
        className: 'u-line',
        title: pickable ? t('bar.pick') : t('bar.label'),
      }
      if (pickable) {
        lineProps['data-usage-trigger'] = '1'
        lineProps['aria-haspopup'] = 'menu'
        lineProps['aria-expanded'] = menuOpen ? 'true' : 'false'
        lineProps.onClick = () => { setSwitchError(null); setMenuOpen((open) => !open) }
      }

      return h('div', { 'data-usage-bar': '1' },
        h('button', lineProps, nodes),
        menuOpen && pickable
          ? h(ModelMenu, {
            groups: catalog.groups,
            current: selection,
            allSelected: everything,
            allLabel: t('bar.allModels'),
            allTitle: t('bar.allTitle'),
            onAll: showAll,
            busy: switching,
            error: switchError,
            onPick: pick,
          })
          : null,
      )
    }

    /**
     * The dock is a flex item of the composer's centred column, so it only
     * shrink-wraps its pills by default; stretching it lets the bar measure
     * against the column and then stop at the input card's cap. The slot keeps
     * its own anchor (`display: contents`), so the built-in readings are
     * hidden through its children rather than through the dock's: the meter
     * and the pills sit at different depths.
     */
    const BAR_STYLE = `
[data-composer-dock] {
  align-self: stretch;
}
[data-usage-bar] {
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  max-width: var(--dsh-composer-card-max-width, 952px);
  position: relative;
  /* Two palettes. The green the theme ships is meant for dark surfaces: on
     white it measures about 2.3:1, which turns 12px text to mush. Light gets a
     deep green, dark keeps the bright one; figures, units and the scope tint
     all read from it. */
  --usage-accent: #15803d;
  --usage-tint: rgba(21, 128, 61, 0.10);
  /* Three readings, three palettes, so a figure's colour says which kind of
     number it is before the label is read: cache quality (80/50 thresholds,
     the same ones ds-usage uses), context pressure (the reverse), and money
     (its own hue, since a cost is a quantity, not a health score). Warning is
     yellow rather than amber so it stays apart from the orange of money. */
  --usage-good: #15803d;
  --usage-warn: #a16207;
  --usage-bad: #b91c1c;
  --usage-cost: #c2410c;
  /* Leading tariff badge: solid green off-peak, solid red peak. */
  --usage-off-bg: #15803d;
  --usage-peak-bg: #b91c1c;
  --usage-badge-fg: #fff;
}
body[data-ds-dark-theme] [data-usage-bar] {
  --usage-accent: #4ade80;
  --usage-tint: rgba(74, 222, 128, 0.14);
  --usage-good: #4ade80;
  --usage-warn: #facc15;
  --usage-bad: #f87171;
  --usage-cost: #fb923c;
  --usage-off-bg: #4ade80;
  --usage-peak-bg: #f87171;
  --usage-badge-fg: #101214;
}
.u-line {
  display: block;
  box-sizing: border-box;
  width: 100%;
  margin: 0;
  padding: 3px 14px 1px;
  border: 0;
  border-radius: 6px;
  background: none;
  font-family: inherit;
  font-size: 11px;
  line-height: 20px;
  text-align: left;
  white-space: pre;
  overflow-x: auto;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary, #61666b);
}
.u-scope {
  padding: 0 6px;
  border-radius: 5px;
  background: var(--usage-tint);
  color: var(--usage-accent);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
/* Tariff badge: the only filled chip on the line. Off-peak is quiet green;
   peak flips to a loud red so an expensive window is hard to miss. */
.u-tariff {
  padding: 0 6px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: 18px;
  text-transform: uppercase;
  color: var(--usage-badge-fg);
}
.u-tariff[data-tone='offpeak'] { background: var(--usage-off-bg); }
.u-tariff[data-tone='peak'] { background: var(--usage-peak-bg); }
[data-usage-trigger] { cursor: pointer; }
[data-usage-trigger]:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #4d6bfe);
  outline-offset: 2px;
}
/* No caret, no tinted slab: the line stays a plain caption, and the pointer
   shape plus the title are the only hints that it opens something. */
.u-group {
  font-weight: 700;
  /* Caps do the labelling, so the colon and the figures keep the weight. */
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--dsw-alias-label-primary, #16181b);
}
.u-label { font-weight: 500; }
/* Figures take the clause's tone: cache and context grade themselves, cost
   keeps a hue of its own. Units do not — '1M' is a capacity footnote, not a
   reading, so it stays on the pale tone. */
.u-seg[data-tone='good'] { --tone: var(--usage-good); }
.u-seg[data-tone='warn'] { --tone: var(--usage-warn); }
.u-seg[data-tone='bad'] { --tone: var(--usage-bad); }
.u-seg[data-tone='cost'] { --tone: var(--usage-cost); }
.u-value {
  font-size: 13px;
  font-weight: 600;
  color: var(--tone, var(--usage-accent));
}
.u-unit { color: var(--dsw-alias-label-tertiary, #81858c); }
.u-punct { color: var(--dsw-alias-label-tertiary, #81858c); }
[data-usage-menu] {
  position: absolute;
  /* The line's own left edge, not the dock's. */
  left: 14px;
  bottom: 100%;
  margin-bottom: 6px;
  z-index: 40;
  /* At least half the composer card, so the provider grouping and the model
     descriptions have room; never wider than the line it hangs from. */
  min-width: 50%;
  max-width: calc(100% - 28px);
  box-sizing: border-box;
  max-height: 320px;
  overflow-y: auto;
  padding: 4px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2, #2c2d30);
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.06));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
  color: var(--dsw-alias-label-primary, #16181b);
}
[data-usage-group] {
  padding: 6px 8px 2px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, #81858c);
}
[data-usage-rule] {
  height: 1px;
  margin: 4px 6px;
  background: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
}
[data-usage-menu] > button {
  display: flex;
  align-items: baseline;
  gap: 4px;
  width: 100%;
  text-align: left;
  background: none;
  border: 0;
  border-radius: 6px;
  padding: 6px 8px;
  font: inherit;
  font-size: 12px;
  color: inherit;
  cursor: pointer;
}
[data-usage-menu] > button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.06)); }
[data-usage-menu] > button:disabled { cursor: default; color: var(--dsw-alias-label-dimmed, #a0a4aa); }
[data-usage-menu] > button[data-current='1'] { color: var(--usage-accent); }
[data-usage-check] { width: 12px; flex: none; }
[data-usage-error] { padding: 4px 8px; font-size: 11px; color: var(--dsw-alias-state-error-primary, #e5484d); }
/* Hide the chat UI's own activity/usage pills only while our bar is actually
   rendered (Flash on the API key). Any other model renders no [data-usage-bar],
   so :has() is false and the harness's original row reappears untouched.
   DSH 0.3.x wraps each list entry in a [data-slot-item] anchor, so the bar is
   a grandchild; older renders put it directly under the slot. Accept both. */
[data-slot="conversation.composer.dock"]:has([data-usage-bar]) > :not([data-usage-bar]):not(:has([data-usage-bar])) { display: none !important; }
[data-composer-dock]:has([data-usage-bar]) > :not([data-slot]):not([data-usage-bar]):not(:has([data-usage-bar])) { display: none !important; }
`

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        hostContext = ctx
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'usage: dictionaries')
        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-usage', 'style')
          style.textContent = BAR_STYLE
          document.head.appendChild(style)
          return () => style.remove()
        }, 'usage: status bar skin')
        ctx.slots.inject('conversation.composer.dock', () => {
          return ctx.slots.register({
          // The chat UI already owns a dock entry called `usage` (its own
          // statistics pill), and a list slot rejects two entries with one id,
          // so this bar must pick a name of its own. `usage-bar` also carries
          // the prefix of everything else this bundle paints.
            name: 'conversation.composer.dock',
            id: 'usage-bar',
            order: 2,
            locale: NS,
          }, StatusBar)
        })
      },
    }
  },
})
