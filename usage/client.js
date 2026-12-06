/**
 * Browser half of usage.
 *
 * Fills the composer dock — the row the input card already reserves under
 * itself, inside the conversation column — with one status bar:
 *
 *   CACHE HIT: session 97.4% last ask 100%  COST: today ¥0.47 sess ¥0.69  CTX: 9.2% 1M
 *
 * The line prints figures only. The model it is counting is already named a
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
 * click. The dock's own occupants (activity pill, context meter, usage pill)
 * are hidden instead of stacked on top of it. Numbers come from the Host route
 * `/api/usage/summary`; the bar only formats them.
 */
window.__ModuleLoader__.load({
  id: '@local/usage',
  factory(require) {
    const React = require('react')
    const { useState, useEffect } = React
    const h = React.createElement
    const NS = 'usage'
    const SUMMARY_PATH = 'api/usage/summary'
    const POLL_MS = 15000

    const en = {
      'meta.title': 'usage',
      'meta.description': 'Replaces the composer statistics row with one status line under the input card: cache hit (session and last ask), estimated cost (today, session, session today), and context occupancy. Cache and context grade themselves by colour, money keeps a hue of its own. Click the line to switch the session model.',
      'bar.label': 'usage',
      'bar.loading': 'usage: loading…',
      'bar.error': 'usage: unavailable',
      'bar.cacheHit': 'cache hit',
      'bar.cost': 'cost',
      'bar.context': 'ctx',
      'bar.session': 'session',
      'bar.sess': 'sess',
      'bar.lastDialog': 'last ask',
      'bar.today': 'today',
      'bar.sessionToday': 'sess today',
      'bar.pick': 'Switch model',
      'bar.pickError': 'Could not switch the model',
      'bar.allBadge': 'all',
      'bar.allModels': 'All models in this session',
      'bar.allTitle': 'Every model this session has run',
    }

    /**
     * The bar's own marks stay in English in both languages: it is a dense
     * one-line readout, and `cache hit` / `last ask` / `session` are shorter
     * and steadier than their translated forms sitting inside one sentence.
     */
    const zh = {
      'meta.title': '用量',
      'meta.description': '用输入框下方的一行状态栏取代统计行：缓存命中（会话与最近对话）、按官方单价估算的费用（今日 / 本会话 / 本会话今日）以及上下文占用。点这一行即可切换本会话模型。',
      'bar.label': '用量',
      'bar.loading': 'usage：加载中…',
      'bar.error': 'usage：不可用',
      'bar.cacheHit': 'cache hit',
      'bar.cost': 'cost',
      'bar.context': 'ctx',
      'bar.session': 'session',
      'bar.sess': 'sess',
      'bar.lastDialog': 'last ask',
      'bar.today': 'today',
      'bar.sessionToday': 'sess today',
      'bar.pick': '切换模型',
      'bar.pickError': '切换模型失败',
      'bar.allBadge': '全部',
      'bar.allModels': '本次会话全部模型',
      'bar.allTitle': '本会话已跑过的所有模型的合计',
    }

    /* ══ usage: the line ════════════════════════════════════════════════════
     *
     * Every string in the status bar is produced here. Restyling the text means
     * editing this block; nothing below reads the layout.
     *
     * The line reads as one sentence. Groups are clauses, joined by SEP_GROUP,
     * and each clause opens with a head and a pale colon:
     *
     *     CACHE HIT: session 97.4% last ask 100%  COST: today ¥0.47 sess ¥0.69  CTX: 9.2% 1M
     *
     * A group is
     *
     *     { key, label, items: [[word, value, unit?], …] }
     *
     * `label` is the clause head (`cache hit`; the stylesheet sets it in caps),
     * followed by a pale colon, `word` the pale word in front of a figure
     * (`session`), `value` the 13px/600 figure itself, and the optional `unit`
     * trails it (`1M`, kept pale — it is a capacity, not a reading). Items are
     * joined by SEP_ITEM. A `null` item is dropped, so a fresh session never
     * prints a row of zeros.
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
     * `r` carries: t, cacheSess, cacheRatio, cacheReq, todayCost, sessionToday, stats,
     * contextPercent, window.
     */

    /** Between items inside one clause. */
    const SEP_ITEM = ' '

    /** Between clauses: two spaces, since nothing else marks the boundary. */
    const SEP_GROUP = '  '

    /** After a clause head. Tinted pale, like the other punctuation. */
    const COLON = ': '

    /** Between the `all` marker and the first clause. */
    const SCOPE_GAP = '  '

    function groupsOf(r) {
      const groups = []

      // Cache hit: the session average first, then the last ask on its own,
      // because a cold request hides behind a warm average.
      const cache = []
      if (r.cacheSess !== null) cache.push([r.t('bar.session'), percent(r.cacheSess)])
      if (r.cacheReq !== null) cache.push([r.t('bar.lastDialog'), percent(r.cacheReq)])
      if (cache.length > 0) {
        groups.push({ key: 'cache', label: r.t('bar.cacheHit'), tone: cacheTone(r.cacheRatio), items: cache })
      }

      // Money: today across the whole app, then this session, then this session
      // today. Money abbreviates `session` to `sess` — the clause is the longest
      // one on the line, and the word is spelled out in full just to its left.
      const cost = []
      if (r.todayCost !== null) {
        cost.push([r.t('bar.today'), `¥${money(r.todayCost)}`])
        if (r.stats !== null) {
          cost.push([r.t('bar.sess'), `¥${money(r.stats.total)}`])
          cost.push([r.t('bar.sessionToday'), `¥${money(r.sessionToday)}`])
        }
      }
      if (cost.length > 0) {
        // Money has a palette of its own: it is a quantity, not a health score.
        groups.push({ key: 'cost', label: r.t('bar.cost'), tone: 'cost', items: cost })
      }

      // Context occupancy against this model's window, the capacity right
      // after the figure: `9.2% 1M`.
      if (r.contextPercent !== null) {
        groups.push({
          key: 'context',
          label: r.t('bar.context'),
          tone: contextTone(r.contextPercent),
          items: [['', percent(r.contextPercent), r.window]],
        })
      }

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

    /** Money keeps up to two decimals: `¥0`, `¥0.22`, `¥1.68`, `¥2.8`. */
    function money(value) {
      return trim(value, 2)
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
      if (!(prompt > 0)) return null
      const rounded = Math.round((read / prompt) * 1000) / 10
      return rounded >= 100 ? 99.9 : rounded
    }

    /** Last-request cache hit is shown as a whole percent. */
    function requestPercent(read, prompt) {
      if (!(prompt > 0)) return null
      return Math.min(100, Math.round((read / prompt) * 100))
    }

    function compactTokens(value) {
      if (!(value > 0)) return null
      if (value >= 1_000_000) {
        const scaled = value / 1_000_000
        return `${Number.isInteger(scaled) ? scaled : Math.round(scaled * 10) / 10}M`
      }
      if (value >= 1_000) {
        const scaled = value / 1_000
        return `${Number.isInteger(scaled) ? scaled : Math.round(scaled * 10) / 10}K`
      }
      return String(Math.round(value))
    }

    /**
     * The runtime names a model bare (`deepseek-flash`); without a catalogue to
     * read display names from, the bar still wants the release whose prices it
     * applies. Unknown ids pass through untouched.
     */
    const MODEL_LABEL = { 'deepseek-flash': 'deepseek-v4.1-flash' }

    /** Read-out for a model the session has not spent anything on yet. */
    const EMPTY_STATS = {
      total: 0,
      today: 0,
      cache: { read: 0, prompt: 0 },
      request: null,
      context: { used: 0, window: 0 },
    }

    /**
     * One model's slice, tolerating logs that name the same release differently
     * (`deepseek-v4.1-flash` vs `deepseek-flash`). A model with no spend of its
     * own reads as zeros rather than borrowing the session total.
     */
    function sliceOf(models, model) {
      if (model === null) return EMPTY_STATS
      if (models[model] !== undefined) return models[model]
      const wanted = MODEL_LABEL[model] || model
      for (const [key, slice] of Object.entries(models)) {
        if ((MODEL_LABEL[key] || key) === wanted) return slice
      }
      return EMPTY_STATS
    }

    /** Today's spend of one model across every session, matching ids like `sliceOf`. */
    function todayOf(byModel, model) {
      if (model === null) return 0
      if (byModel[model] !== undefined) return byModel[model]
      const wanted = MODEL_LABEL[model] || model
      for (const [key, value] of Object.entries(byModel)) {
        if ((MODEL_LABEL[key] || key) === wanted) return value
      }
      return 0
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

    function useSummary(sessionId) {
      const [snapshot, setSnapshot] = useState(null)
      const [failed, setFailed] = useState(false)
      useEffect(() => {
        let alive = true
        let timer = null
        const load = async () => {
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
            setSnapshot(body)
            setFailed(false)
          } catch {
            if (alive) setFailed(true)
          }
          if (alive) timer = setTimeout(load, POLL_MS)
        }
        load()
        const onVisible = () => { if (document.visibilityState === 'visible') load() }
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          alive = false
          if (timer !== null) clearTimeout(timer)
          document.removeEventListener('visibilitychange', onVisible)
        }
      }, [sessionId])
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
      const { snapshot, failed } = useSummary(sessionId)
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
      // made every model view report `sess today 0`.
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

      const cacheRatio = stats && stats.cache.prompt > 0 ? stats.cache.read / stats.cache.prompt : null
      const cacheSess = stats ? hitPercent(stats.cache.read, stats.cache.prompt) : null
      const cacheReq = stats && stats.request ? requestPercent(stats.request.read, stats.request.prompt) : null
      // One decimal: two models at nearly the same prompt length must not read
      // as the same number. Clamped at 100, which is the only value shown whole.
      const contextPercent = stats && stats.context.window > 0 && stats.context.used > 0
        ? Math.min(100, Math.round((stats.context.used / stats.context.window) * 1000) / 10)
        : null

      // The line is composed in `groupsOf` above; this only hands it a reading.
      const groups = groupsOf({
        t,
        cacheSess,
        cacheRatio,
        cacheReq,
        todayCost,
        // Read only by the commented `sess today` figure in `groupsOf`.
        sessionToday,
        stats,
        contextPercent,
        window: stats && stats.context.window > 0 ? compactTokens(stats.context.window) || '—' : '—',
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

      const status = snapshot === null
        ? t(failed ? 'bar.error' : 'bar.loading')
        : null

      const nodes = []
      if (status === null) {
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
}
body[data-ds-dark-theme] [data-usage-bar] {
  --usage-accent: #4ade80;
  --usage-tint: rgba(74, 222, 128, 0.14);
  --usage-good: #4ade80;
  --usage-warn: #facc15;
  --usage-bad: #f87171;
  --usage-cost: #fb923c;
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
[data-slot="conversation.composer.dock"] > :not([data-usage-bar]) { display: none !important; }
[data-composer-dock] > :not([data-slot]):not([data-usage-bar]) { display: none !important; }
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
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          // The chat UI already owns a dock entry called `usage` (its own
          // statistics pill), and a list slot rejects two entries with one id,
          // so this bar must pick a name of its own. `usage-bar` also carries
          // the prefix of everything else this bundle paints.
          name: 'conversation.composer.dock',
          id: 'usage-bar',
          order: 2,
          locale: NS,
        }, StatusBar))
      },
    }
  },
})
