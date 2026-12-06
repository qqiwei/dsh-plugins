/**
 * Upstream smoke check. Run with `npm run check:upstream`.
 * Exits non-zero when no free model is found, which is the fastest way to tell
 * whether a "no models" report is a plugin bug or an upstream change.
 */
import { buildCatalog } from '../lib/catalog.js'
import { baseUrlsOf, fetchKiloListing } from '../lib/kilo.js'

try {
  const { rows, base } = await fetchKiloListing({})
  const catalog = buildCatalog(rows)
  console.log(`candidates: ${baseUrlsOf({}).join(', ')}`)
  console.log(`answered:   ${base}`)
  console.log(`listing:    ${rows.length} rows`)
  console.log(`free:       ${catalog.length} models`)
  for (const entry of catalog.slice(0, 12)) {
    console.log(`  ${entry.id.padEnd(42)} ctx=${entry.contextWindow} out=${entry.maxOutput}`)
  }
  if (catalog.length > 12) console.log(`  ... ${catalog.length - 12} more`)
  if (catalog.length === 0) process.exitCode = 1
} catch (error) {
  console.error(`check failed: ${error?.message ?? error}`)
  process.exitCode = 1
}
