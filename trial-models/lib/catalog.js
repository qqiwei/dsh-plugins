/**
 * Turn raw Kilo `/models` rows into the small catalog the adapter needs.
 * Nothing here is persisted as a trusted snapshot: a refresh replaces the
 * whole catalog, so upstream additions and removals need no code change.
 */

function number(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value
    : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value)
      : undefined
}

function displayName(row, id) {
  if (typeof row.name === 'string' && row.name.trim() !== '') return row.name.trim()
  const tail = id.includes('/') ? id.slice(id.lastIndexOf('/') + 1) : id
  return tail.replace(/(?:^|[-_])free(?:$|[-_.])/i, '').replace(/[-_]/g, ' ').trim() || id
}

/** One raw listing row -> one catalog entry, or null when it is not free. */
export function toEntry(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null
  if (row.isFree !== true) return null
  if (typeof row.id !== 'string' || row.id.trim() === '') return null

  const id = row.id.trim()
  const contextWindow = number(row.context_length)
    ?? number(row.top_provider?.context_length)
    ?? 131072
  const maxOutput = number(row.top_provider?.max_completion_tokens)
    ?? number(row.max_output)
    ?? 32768
  const modalities = Array.isArray(row.architecture?.input_modalities)
    ? row.architecture.input_modalities
    : []
  const reasoning = Array.isArray(row.supported_parameters)
    && row.supported_parameters.includes('reasoning')

  return {
    id,
    name: displayName(row, id),
    contextWindow,
    maxOutput,
    vision: modalities.includes('image'),
    reasoning,
    description: reasoning
      ? 'Kilo free pool · keyless · reasoning available'
      : 'Kilo free pool · keyless',
  }
}

/** Dedupe by id, preserving upstream order. */
export function buildCatalog(rows) {
  const seen = new Set()
  const entries = []
  for (const row of Array.isArray(rows) ? rows : []) {
    const entry = toEntry(row)
    if (entry === null || seen.has(entry.id)) continue
    seen.add(entry.id)
    entries.push(entry)
  }
  return entries
}
