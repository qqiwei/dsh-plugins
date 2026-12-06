/**
 * Kilo public gateway transport for trial-models.
 *
 * Only two calls live here: GET /models for the free roster and POST
 * /chat/completions for a streamed turn. Both are keyless. No model ids are
 * hardcoded; the listing is re-read at runtime, which is what keeps model
 * churn from turning into plugin releases.
 */

const DEFAULT_BASE = 'https://ai-gateway.kilo.ai/api/v1'
const FALLBACK_BASE = 'https://api.kilo.ai/api/gateway'
const USER_AGENT = 'dsh-trial-models/0.1'
const ATTRIBUTION = {
  'http-referer': 'https://kilo.ai/',
  'x-title': 'trial-models',
}

/** ETags are kept per base so a refresh can answer 304 without a full body. */
const listingCache = new Map()

/** Candidate bases, newest default first. An override disables the fallback. */
export function baseUrlsOf(config = {}) {
  const override = config.baseUrl ?? process.env.DSH_TRIAL_MODELS_KILO_BASE
  const raw = override ? [override] : [DEFAULT_BASE, FALLBACK_BASE]
  return raw.map(value => String(value).replace(/\/+$/, ''))
}

/** The first candidate base; used as the final fallback when listing fails. */
export function baseUrlOf(config = {}) {
  return baseUrlsOf(config)[0]
}

function fail(status, message, code) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function rowsOf(payload) {
  if (Array.isArray(payload?.data)) return payload.data
  if (Array.isArray(payload?.models)) return payload.models
  if (Array.isArray(payload)) return payload
  return []
}

async function fetchListingFrom(base, { signal, timeoutMs } = {}) {
  const cached = listingCache.get(base)
  const headers = {
    accept: 'application/json',
    'user-agent': USER_AGENT,
    ...ATTRIBUTION,
    ...(cached?.etag ? { 'if-none-match': cached.etag } : {}),
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  timer.unref?.()
  const onAbort = () => controller.abort(signal?.reason)
  if (signal?.aborted === true) onAbort()
  else signal?.addEventListener?.('abort', onAbort, { once: true })

  try {
    const response = await fetch(`${base}/models`, {
      headers,
      redirect: 'error',
      signal: controller.signal,
    })
    if (response.status === 304 && cached) return cached.rows

    const text = await response.text()
    if (!response.ok) {
      let detail = text.slice(0, 200) || `HTTP ${response.status}`
      try {
        detail = JSON.parse(text)?.error?.message ?? detail
      } catch {}
      throw fail(response.status, `Kilo listing failed: ${detail}`, response.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM')
    }

    let payload
    try {
      payload = JSON.parse(text)
    } catch {
      throw fail(response.status, 'Kilo listing returned non-JSON', 'BAD_RESPONSE')
    }

    const rows = rowsOf(payload)
    const etag = response.headers.get('etag')
    if (typeof etag === 'string' && etag !== '') listingCache.set(base, { etag, rows })
    return rows
  } catch (error) {
    if (error?.code === 'RATE_LIMITED' || error?.code === 'UPSTREAM' || error?.code === 'BAD_RESPONSE') throw error
    if (signal?.aborted === true) throw error
    if (error?.name === 'AbortError') throw fail(0, 'Kilo listing timed out', 'TIMEOUT')
    throw fail(0, `Kilo listing failed: ${error?.message ?? error}`, 'TRANSPORT')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener?.('abort', onAbort)
  }
}

/**
 * Fetch the free roster. Tries the default base then the older documented one.
 * Returns the base that answered so inference uses the same gateway.
 */
export async function fetchKiloListing({ config = {}, signal, timeoutMs = 15000 } = {}) {
  const bases = baseUrlsOf(config)
  let lastError
  for (const base of bases) {
    if (signal?.aborted === true) throw signal.reason ?? new Error('aborted')
    try {
      const rows = await fetchListingFrom(base, { signal, timeoutMs })
      return { rows, base }
    } catch (error) {
      lastError = error
    }
  }
  throw lastError ?? fail(0, 'no Kilo base configured', 'CONFIG')
}

/** Split one SSE event into its joined `data:` payload, if any. */
function dataOf(event) {
  const data = event
    .split('\n')
    .filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trimStart())
    .join('\n')
  return data === '' ? undefined : data
}

/** POST one streamed turn. Each parsed payload is handed to `onEvent`. */
export async function postKiloStreamed({ base, body, signal, onEvent }) {
  if (!base) throw fail(0, 'missing Kilo base URL', 'CONFIG')

  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'text/event-stream',
      'user-agent': USER_AGENT,
      ...ATTRIBUTION,
    },
    body: JSON.stringify(body),
    redirect: 'error',
    signal,
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    let detail = text.slice(0, 300) || `HTTP ${response.status}`
    try {
      detail = JSON.parse(text)?.error?.message ?? detail
    } catch {}
    const code = response.status === 429 ? 'RATE_LIMITED'
      : response.status === 401 || response.status === 403 ? 'UNAUTHORIZED'
        : 'UPSTREAM'
    throw fail(response.status, `Kilo request failed: ${detail}`, code)
  }
  if (!response.body) throw fail(response.status, 'Kilo stream returned no body', 'EMPTY')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let sawSse = false
  let done = false

  const emit = (raw) => {
    const data = dataOf(raw)
    if (data === undefined) return false
    if (data === '[DONE]') {
      done = true
      return true
    }
    sawSse = true
    onEvent(JSON.parse(data))
    return true
  }

  while (!done) {
    const { value, done: streamDone } = await reader.read()
    if (streamDone) break
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')

    let index
    while (!done && (index = buffer.indexOf('\n\n')) !== -1) {
      const raw = buffer.slice(0, index)
      buffer = buffer.slice(index + 2)
      if (emit(raw)) continue
      // Comment / keepalive frames (: KILO PROCESSING) are deliberately ignored.
    }
  }

  buffer += decoder.decode()
  const tail = buffer.trim()
  if (tail !== '' && !done) {
    if (!emit(tail) && tail.startsWith('{')) onEvent(JSON.parse(tail))
  }
  await reader.cancel().catch(() => {})
}
