/**
 * Roster review. Run with `npm run check:roster`.
 *
 * Reads the persisted ledger and prints the allowlist, the denylist, and the
 * models newly observed on the last refresh. Use it to decide which new model
 * ids to add to `config.allowlist` in your profile's cordis.patch.yml.
 */
import { allowlistOf, readState, stateFileOf } from '../lib/roster.js'

const config = {}
const stateFile = stateFileOf(config)
const state = readState(stateFile)
// Prefer the snapshot the Host last wrote; fall back to the built-in default
// before the first refresh.
const allowlist = state.allowlist.length > 0 ? state.allowlist : allowlistOf(config)
const allow = new Set(allowlist)
const denylist = state.seen.filter(id => !allow.has(id))

console.log(`state:      ${stateFile}`)
console.log(`updated:    ${state.updatedAt ?? '(never)'}`)
console.log(`seen:       ${state.seen.length} models`)
console.log(`allowlist:  ${allowlist.length}`)
for (const id of allowlist) console.log(`  + ${id}`)
console.log(`denylist:   ${denylist.length}`)
for (const id of denylist) console.log(`  - ${id}`)
