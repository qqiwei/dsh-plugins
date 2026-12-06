/**
 * Host half of trial-models.
 *
 * Registers one provider route backed by Kilo's public keyless free pool.
 * The roster is fetched at startup, on model discovery, and every 30 minutes;
 * a failed refresh keeps the last good catalog. No browser half, no settings
 * page, no credentials, no persisted model snapshot in source.
 */

import { KiloAdapter, ROUTE, ROUTE_LABEL } from './lib/adapter.js'
import { buildCatalog } from './lib/catalog.js'
import { baseUrlOf, fetchKiloListing } from './lib/kilo.js'

export const name = 'trial-models'
export const inject = ['llm']

const REFRESH_MS = 30 * 60 * 1000

export function apply(ctx, config = {}) {
  const warn = message => ctx.logger?.warn?.(message) ?? console.warn(message)

  let baseUrl = baseUrlOf(config)
  let catalog = []
  let membership = { [ROUTE]: [] }

  const state = () => ({ catalog, membership, baseUrl })
  const adapter = new KiloAdapter({
    state,
    baseUrl: () => baseUrl,
    warn,
  })

  /** Registration is created below; refresh() may be called from its hooks. */
  let registration = null

  async function refresh() {
    try {
      // Cordis only exposes declared injects; `lifetime` is not one here,
      // so an optional read still throws and aborts the whole first refresh.
      const { rows, base } = await fetchKiloListing({ config })
      catalog = buildCatalog(rows)
      baseUrl = base
      membership = { [ROUTE]: catalog.map(entry => entry.id) }
      registration?.replace([ROUTE])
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
