/**
 * Host half of trial-models.
 *
 * Registers one provider route backed by Kilo's public keyless free pool, but
 * exposes only ids on the configured allowlist. The roster is fetched at
 * startup, on model discovery, and every 30 minutes; a failed refresh keeps
 * the last good catalog. Newly seen models are logged and served on a read-only
 * status route so they can be allow/denied deliberately.
 */

import { KiloAdapter, ROUTE, ROUTE_LABEL } from './lib/adapter.js'
import { buildCatalog } from './lib/catalog.js'
import { baseUrlOf, fetchKiloListing } from './lib/kilo.js'
import { allowlistOf, reconcile, stateFileOf } from './lib/roster.js'

export const name = 'trial-models'
export const inject = ['llm', 'connection']

const REFRESH_MS = 30 * 60 * 1000
const STATUS_ROUTE = '/api/trial-models/status'

/** JSON response with caching disabled. */
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

export function apply(ctx, config = {}) {
  const warn = message => ctx.logger?.warn?.(message) ?? console.warn(message)
  const info = message => ctx.logger?.info?.(message) ?? console.info(message)

  const allowed = allowlistOf(config)
  const stateFile = stateFileOf(config)

  let baseUrl = baseUrlOf(config)
  let catalog = []
  let membership = { [ROUTE]: [] }
  let roster = {
    allowlist: allowed,
    denylist: [],
    seen: [],
    added: [],
    removed: [],
    updatedAt: null,
    stateFile,
  }
  /** Full upstream view, for the status route; never registered with dsh. */
  let seenEntries = []

  const state = () => ({ catalog, membership, baseUrl })
  const adapter = new KiloAdapter({
    state,
    baseUrl: () => baseUrl,
    warn,
  })

  /** Registration is created below; refresh() may be called from its hooks. */
  let registration = null

  /** Report newly observed models once, as a single copy-pasteable block. */
  function reportNew(added) {
    if (added.length === 0) return
    const lines = added.map(id => {
      const entry = seenEntries.find(candidate => candidate.id === id)
      return `  - ${id}${entry?.name ? `  (${entry.name})` : ''}`
    })
    warn(`trial-models: ${added.length} new upstream model(s) detected; all are denied by default (not on the allowlist):\n${lines.join('\n')}\n  To allow one, add its id to config.allowlist in the trial-models patch, then reload the profile. Review anytime at ${STATUS_ROUTE} or ${stateFile}`)
  }

  async function refresh() {
    try {
      // Cordis only exposes declared injects; `lifetime` is not one here,
      // so an optional read still throws and aborts the whole first refresh.
      const { rows, base } = await fetchKiloListing({ config })
      seenEntries = buildCatalog(rows)
      const result = reconcile(seenEntries, config)
      catalog = result.catalog
      baseUrl = base
      membership = { [ROUTE]: catalog.map(entry => entry.id) }
      roster = {
        allowlist: result.allowlist,
        denylist: result.denylist,
        seen: result.seen,
        added: result.added,
        removed: result.removed,
        updatedAt: result.updatedAt,
        stateFile: result.stateFile,
      }
      registration?.replace([ROUTE])
      reportNew(result.added)
      if (result.removed.length > 0) {
        info(`trial-models: ${result.removed.length} upstream model(s) no longer listed: ${result.removed.join(', ')}`)
      }
      return catalog
    } catch (error) {
      if (catalog.length === 0) throw error
      warn(`trial-models: listing refresh failed, keeping ${catalog.length} cached models: ${error?.message ?? error}`)
      return catalog
    }
  }

  registration = ctx.llm.registerAdapter([ROUTE], adapter)
  ctx.llm.registerConfigurableProviders?.([
    {
      provider: ROUTE,
      displayName: ROUTE_LABEL,
      settingsNs: ctx.fiber?.entry?.options?.id ?? name,
      settingsPath: [],
    },
  ])

  ctx.llm.registerModelDiscovery?.(ctx.fiber?.entry?.options?.id ?? name, async () => {
    await refresh()
    return catalog.map(entry => ({
      id: entry.id,
      name: entry.name,
      contextWindow: entry.contextWindow,
      maxTokens: entry.maxOutput,
      inputModalities: entry.vision ? ['text', 'image'] : ['text'],
    }))
  })

  // Read-only roster review: allowlist, denylist, and newly seen models.
  ctx.effect(() => ctx.connection.fetch.register({
    path: STATUS_ROUTE,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => json({
      provider: ROUTE,
      allowlist: roster.allowlist,
      denylist: roster.denylist,
      registered: catalog.map(entry => ({ id: entry.id, name: entry.name })),
      newlySeen: roster.added.map(id => ({
        id,
        ...(seenEntries.find(entry => entry.id === id)
          ? { name: seenEntries.find(entry => entry.id === id).name }
          : {}),
      })),
      noLongerListed: roster.removed,
      upstream: seenEntries.map(entry => ({ id: entry.id, name: entry.name })),
      stateFile: roster.stateFile,
      updatedAt: roster.updatedAt,
    }),
  }), 'trial-models: status route')

  ctx.on?.('loader/volatile-update', () => registration?.replace([ROUTE]))

  void refresh().catch(error => {
    warn(`trial-models: initial listing failed: ${error?.message ?? error}`)
  })

  const timer = setInterval(() => {
    void refresh().catch(error => {
      warn(`trial-models: periodic listing failed: ${error?.message ?? error}`)
    })
  }, REFRESH_MS)
  timer.unref?.()

  ctx.effect(() => () => {
    clearInterval(timer)
    registration?.()
  }, 'trial-models: dispose')
}
