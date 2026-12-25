/**
 * Allowlist / denylist roster for the Kilo free pool.
 *
 * The allowlist is the single source of truth: only ids on it are registered
 * with dsh, so the model picker shows a short, vetted list. Everything ever
 * seen upstream but not on the allowlist is, by definition, on the denylist.
 * A small JSON state file remembers every id seen so a refresh can tell which
 * models are new and surface them for a allow/deny decision.
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Vetted default: the only free model that answered a reasoning task in full. */
export const DEFAULT_ALLOWLIST = Object.freeze(['upstage/solar-mini-4-5-free'])

/** Where the seen-id ledger lives. A leading `~` is expanded. */
export function stateFileOf(config = {}) {
  const raw = typeof config.stateFile === 'string' && config.stateFile.trim() !== ''
    ? config.stateFile.trim()
    : path.join(os.homedir(), '.dsh', 'storages', 'trial-models', 'roster.json')
  return raw.startsWith('~') ? path.join(os.homedir(), raw.slice(1)) : raw
}

/** Accept an array of ids, an array of `{id}` objects, or a separated string. */
function idList(value, fallback = []) {
  if (Array.isArray(value)) {
    const seen = new Set()
    const out = []
    for (const item of value) {
      const id = typeof item === 'string' ? item.trim()
        : item && typeof item === 'object' && typeof item.id === 'string' ? item.id.trim()
          : ''
      if (id !== '' && !seen.has(id)) {
        seen.add(id)
        out.push(id)
      }
    }
    return out
  }
  if (typeof value === 'string' && value.trim() !== '') return idList(value.split(/[\s,]+/))
  return [...fallback]
}

/** The authoritative whitelist. An empty config falls back to the vetted one. */
export function allowlistOf(config = {}) {
  const list = idList(config.allowlist ?? config.allow ?? config.whitelist, [])
  return list.length > 0 ? list : [...DEFAULT_ALLOWLIST]
}

function emptyState() {
  return { version: 1, allowlist: [], seen: [], updatedAt: null }
}

/** Read the seen-id ledger; a missing or broken file starts from empty. */
export function readState(stateFile) {
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
    return {
      version: 1,
      allowlist: idList(parsed.allowlist),
      seen: idList(parsed.seen),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    }
  } catch {
    return emptyState()
  }
}

/** Atomically persist the seen-id ledger plus the active allowlist snapshot. */
export function writeState(stateFile, state) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true })
  const tmp = `${stateFile}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify({
    version: 1,
    allowlist: state.allowlist,
    seen: state.seen,
    updatedAt: new Date().toISOString(),
  }, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, stateFile)
}

/**
 * Fold one observed upstream catalog into the persisted ledger.
 *
 * Returns the allowlisted catalog (what dsh should see), the maintained
 * denylist (every seen id not on the allowlist), and the ids newly observed
 * on this refresh so the caller can notify the user.
 */
export function reconcile(entries, config = {}, state = readState(stateFileOf(config))) {
  const stateFile = stateFileOf(config)
  const allow = allowlistOf(config)
  const allowSet = new Set(allow)

  const observed = entries.map(entry => entry.id).filter(id => typeof id === 'string' && id !== '')
  const observedSet = new Set(observed)
  const previous = new Set(state.seen)

  const added = observed.filter(id => !previous.has(id))
  const removed = [...previous].filter(id => !observedSet.has(id))
  const seen = [...new Set([...state.seen, ...observed])]
  const next = { version: 1, allowlist: allow, seen, updatedAt: new Date().toISOString() }
  writeState(stateFile, next)

  return {
    stateFile,
    catalog: entries.filter(entry => allowSet.has(entry.id)),
    allowlist: allow,
    denylist: seen.filter(id => !allowSet.has(id)),
    seen,
    added,
    removed,
    updatedAt: next.updatedAt,
  }
}
