/**
 * Host half of the usage bundle.
 *
 * Serves one exact Fetch route under the connection's `/api` channel with a
 * usage snapshot for the status bar: today across every session touched since
 * midnight (Beijing), plus the session currently in view. Cost stays on the
 * host because only the durable log knows every message's timestamp, which is
 * what peak/off-peak pricing needs.
 */
import { buildSummary } from './lib/summary.js'

/** Exact route below `/api`; the browser half fetches the same path. */
const ROUTE = '/api/usage/summary'

/**
 * Session ids are opaque to this plugin (`session-<uuid>` in practice), but the
 * query string must never be able to address a path: allow a leading
 * alphanumeric, then only id-safe characters, with no separators or leading dot.
 */
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

export const inject = ['connection', 'sessionQuery']

/** JSON response with caching disabled. */
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** The validated `session` query parameter, `undefined` when absent. */
function sessionOf(request) {
  const raw = new URL(request.url).searchParams.get('session')
  if (raw === null || raw === '') return { ok: true, session: undefined }
  if (!SESSION_ID.test(raw)) return { ok: false, session: undefined }
  return { ok: true, session: raw }
}

/** Host config: `metric` picks the reading, `prices` holds per-model unit prices. */
export function apply(ctx, config = {}) {
  ctx.effect(() => ctx.connection.fetch.register({
    path: ROUTE,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const { ok, session } = sessionOf(request)
      if (!ok) return json({ error: 'invalid session id' }, 400)
      try {
        return json(await buildSummary(ctx.sessionQuery, session, config))
      } catch (error) {
        // Keep local paths out of the response; the host log keeps the detail.
        console.error('usage: summary failed', error)
        return json({ error: 'summary unavailable' }, 500)
      }
    },
  }), 'usage: summary route')
}
