/**
 * Minimal dsh provider adapter for the Kilo free pool.
 *
 * Implements the small surface dsh expects: listModels / resolveModel /
 * prepareCall / stream. `stream` is an async generator that emits the block
 * protocol chunks plus the final `usage` and `finish` chunks.
 */

import { postKiloStreamed } from './kilo.js'

export const ROUTE = 'trial-models'
export const ROUTE_LABEL = 'Trial models (Kilo free)'

const REASONING_FIELDS = ['reasoning', 'reasoning_content', 'reasoning_text', 'thinking']
/** dsh requires effort metadata as {id, name} objects, not bare strings. */
const REASONING_EFFORTS = Object.freeze([
  Object.freeze({ id: 'low', name: 'Low' }),
  Object.freeze({ id: 'medium', name: 'Medium' }),
  Object.freeze({ id: 'high', name: 'High' }),
])
const REASONING_EFFORT_IDS = REASONING_EFFORTS.map(effort => effort.id)

/** Synchronous visual-token estimate; the harness needs it for image payloads. */
const FALLBACK_IMAGE_PRICING = Object.freeze({
  priceImages(images) {
    return (Array.isArray(images) ? images : []).map(image => image?.offloaded === true
      ? { visualTokens: 0, text: '[image omitted]' }
      : { visualTokens: 1024, text: '[image]' })
  },
})

function reasoningOf(delta) {
  for (const field of REASONING_FIELDS) {
    const value = delta?.[field]
    if (typeof value === 'string' && value !== '') return value
  }
  if (Array.isArray(delta?.reasoning_details)) {
    let text = ''
    for (const part of delta.reasoning_details) {
      if (typeof part?.text === 'string') text += part.text
    }
    if (text !== '') return text
  }
  return undefined
}

function mapUsage(usage) {
  if (!usage || typeof usage !== 'object') return undefined
  const num = (value) => typeof value === 'number' && Number.isFinite(value) ? value
    : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value)
      : undefined
  const prompt = num(usage.prompt_tokens ?? usage.input_tokens)
  const completion = num(usage.completion_tokens ?? usage.output_tokens)
  if (prompt === undefined && completion === undefined) return undefined

  const cached = num(usage.prompt_tokens_details?.cached_tokens ?? usage.input_tokens_details?.cached_tokens) ?? 0
  const reasoning = num(usage.completion_tokens_details?.reasoning_tokens ?? usage.output_tokens_details?.reasoning_tokens)
  const out = {
    inputTokens: Math.max(0, (prompt ?? 0) - cached),
    outputTokens: completion ?? 0,
    totalTokens: (prompt ?? 0) + (completion ?? 0),
  }
  if (cached > 0) out.cacheReadTokens = cached
  if (reasoning > 0) out.reasoningTokens = reasoning
  return out
}

function finishReason(token) {
  if (token === 'tool_calls' || token === 'tool_use' || token === 'function_call') return { kind: 'tool-calls' }
  if (['length', 'max_tokens', 'max_output_tokens', 'incomplete'].includes(token)) return { kind: 'max-tokens' }
  return { kind: 'stop' }
}

/** Buffer one Chat-completions stream into dsh block chunks. */
function createSink(emit) {
  let next = 0
  let lastToolKey = 'c0'
  const open = new Map()
  const state = {
    sawText: false,
    sawReasoning: false,
    sawToolCall: false,
    finish: undefined,
    usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  }

  const blockTypeOf = (kind) => kind === 'tool-call' ? 'tool-call' : kind

  function slot(key, kind) {
    let block = open.get(key)
    if (block !== undefined) return block
    block = {
      index: next++,
      kind,
      text: '',
      args: '',
      id: '',
      name: '',
    }
    open.set(key, block)
    emit({ type: 'block-start', index: block.index, blockType: blockTypeOf(kind) })
    return block
  }

  function delta(key, kind, text) {
    if (typeof text !== 'string' || text === '') return
    const block = slot(key, kind)
    block.text += text
    if (kind === 'reasoning') {
      state.sawReasoning = true
      emit({ type: 'reasoning-delta', index: block.index, text })
    } else {
      state.sawText = true
      emit({ type: 'text-delta', index: block.index, text })
    }
  }

  function toolKey(call) {
    if (call?.index !== undefined && call?.index !== null) {
      lastToolKey = `c${call.index}`
      return lastToolKey
    }
    if (typeof call?.id === 'string' && call.id !== '') {
      lastToolKey = `cid:${call.id}`
      return lastToolKey
    }
    return lastToolKey
  }

  function push(payload) {
    if (payload?.usage) state.usage = mapUsage(payload.usage) ?? state.usage
    for (const choice of payload?.choices ?? []) {
      const deltaPayload = choice?.delta ?? {}
      const reasoning = reasoningOf(deltaPayload)
      if (reasoning !== undefined) delta('r', 'reasoning', reasoning)
      if (typeof deltaPayload.content === 'string') delta('t', 'text', deltaPayload.content)
      if (typeof deltaPayload.refusal === 'string' && deltaPayload.refusal !== '') {
        delta('t', 'text', deltaPayload.refusal)
      }
      for (const call of deltaPayload.tool_calls ?? []) {
        state.sawToolCall = true
        const key = toolKey(call)
        const block = slot(key, 'tool-call')
        if (typeof call?.id === 'string' && call.id !== '') block.id = call.id
        const name = call?.function?.name
        if (typeof name === 'string' && name !== '') block.name = name
        const args = call?.function?.arguments
        if (typeof args === 'string' && args !== '') {
          block.args += args
          emit({
            type: 'tool-call-delta',
            index: block.index,
            id: block.id,
            ...(block.name !== '' ? { name: block.name } : {}),
            argumentsDelta: args,
          })
        }
      }
      if (choice?.finish_reason) state.finish = choice.finish_reason
    }
  }

  function close() {
    for (const block of open.values()) {
      if (block.kind === 'tool-call') {
        emit({
          type: 'block-end',
          index: block.index,
          block: {
            type: 'tool-call',
            id: block.id,
            name: block.name,
            arguments: block.args === '' ? '{}' : block.args,
          },
        })
      } else {
        emit({
          type: 'block-end',
          index: block.index,
          block: { type: block.kind, text: block.text },
        })
      }
    }
    open.clear()
  }

  return {
    push,
    close,
    get usage() { return state.usage },
    get sawText() { return state.sawText },
    get sawReasoning() { return state.sawReasoning },
    get sawToolCall() { return state.sawToolCall },
    finishReason: () => finishReason(state.finish),
  }
}

/** Host messages (possibly with content parts) -> Chat wire messages. */
function toChatMessages(messages) {
  if (!Array.isArray(messages)) return []
  const out = []
  for (const message of messages) {
    if (!message || typeof message !== 'object') continue
    const role = message.role ?? 'user'
    const content = message.content
    if (typeof content === 'string') {
      out.push({ role, content })
      continue
    }
    if (!Array.isArray(content)) continue

    const parts = []
    for (const part of content) {
      if (!part || typeof part !== 'object') continue
      if (part.type === 'text' && typeof part.text === 'string') {
        parts.push({ type: 'text', text: part.text })
        continue
      }
      if (part.type === 'image' || part.type === 'image_url') {
        const url = part.image ?? part.url ?? (typeof part.image_url === 'string' ? part.image_url : part.image_url?.url)
        if (typeof url === 'string' && url !== '') parts.push({ type: 'image_url', image_url: { url } })
      }
    }
    if (parts.length === 1 && parts[0].type === 'text') out.push({ role, content: parts[0].text })
    else if (parts.length > 0) out.push({ role, content: parts })
  }
  return out
}

function toToolDefs(tools) {
  if (!Array.isArray(tools)) return []
  const out = []
  for (const tool of tools) {
    if (!tool || typeof tool !== 'object') continue
    if (tool.type === 'function' && tool.function) {
      out.push(tool)
      continue
    }
    if (typeof tool.name === 'string' && tool.name !== '') {
      out.push({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description ?? '',
          parameters: tool.parameters ?? tool.input_schema ?? { type: 'object', properties: {} },
        },
      })
    }
  }
  return out
}

function effortPatch(effort, entry) {
  if (entry.reasoning !== true) return null
  const value = typeof effort === 'string' ? effort.toLowerCase() : ''
  if (['off', 'disabled', 'none'].includes(value)) return { reasoning: { enabled: false } }
  if (REASONING_EFFORT_IDS.includes(value)) return { reasoning: { effort: value } }
  return null
}

function buildPayload(entry, options) {
  const messages = []
  if (typeof options.system === 'string' && options.system !== '') {
    messages.push({ role: 'system', content: options.system })
  }
  messages.push(...toChatMessages(options.messages ?? []))

  const requested = Number(options.maxTokens)
  const maxTokens = Number.isFinite(requested) && requested > 0
    ? Math.min(requested, entry.maxOutput)
    : Math.min(8192, entry.maxOutput)

  const payload = {
    model: entry.id,
    messages,
    stream: true,
    max_tokens: maxTokens,
  }
  const tools = toToolDefs(options.tools)
  if (tools.length > 0) payload.tools = tools
  const patch = effortPatch(options.reasoningEffort, entry)
  if (patch !== null) Object.assign(payload, patch)
  return payload
}

export class KiloAdapter {
  constructor({ state, baseUrl, warn } = {}) {
    this.state = state ?? (() => ({ catalog: [], membership: {}, baseUrl: '' }))
    this.baseUrl = baseUrl ?? (() => '')
    this.warn = warn ?? (() => {})
  }

  /** Provider metadata required by the host at registration time. */
  providerInfo(provider) {
    return { id: provider, name: provider === ROUTE ? ROUTE_LABEL : provider }
  }

  /** Conservative retry policy; quota errors are left to the caller. */
  providerRetryPolicy() {
    return Object.freeze({
      mode: 'normal',
      maxRetries: 1,
      retryableCodes: Object.freeze(['EMPTY_RESPONSE', 'SERVER', 'TIMEOUT', 'TRANSPORT', 'UPSTREAM']),
      initialDelayMs: 700,
      maxDelayMs: 8000,
      jitterRatio: 0.2,
    })
  }

  imageRequestPricing(_provider, _model) {
    return FALLBACK_IMAGE_PRICING
  }

  async listModels(provider) {
    if (provider !== ROUTE) return []
    return this.state().catalog.map(entry => ({
      provider,
      id: entry.id,
      name: entry.name,
      description: entry.description,
      inputModalities: entry.vision ? ['text', 'image'] : ['text'],
    }))
  }

  async resolveModel(provider, model) {
    const id = String(model ?? '').trim()
    const entry = this.state().catalog.find(candidate => candidate.id === id)
    return {
      provider,
      id,
      name: entry?.name ?? id,
      inputModalities: entry?.vision ? ['text', 'image'] : ['text'],
      context: { contextWindow: entry?.contextWindow ?? 131072 },
      defaultMaxTokens: Math.min(entry?.maxOutput ?? 32768, 8192),
      ...(entry?.reasoning === true
        ? { reasoning: { efforts: REASONING_EFFORTS, defaultEffort: 'high' } }
        : {}),
    }
  }

  async prepareCall(provider, model) {
    const snapshot = this.state()
    const id = String(model ?? '').trim()
    const entry = snapshot.catalog.find(candidate => candidate.id === id) ?? null
    return {
      model: await this.resolveModel(provider, model),
      stream: options => this.stream(options, entry, snapshot),
    }
  }

  async *stream(options, pinned, snapshot = this.state()) {
    const chunks = []
    const emit = chunk => chunks.push(chunk)
    const sink = createSink(emit)
    const id = String(options?.model ?? pinned?.id ?? '').trim()
    const entry = pinned ?? snapshot.catalog.find(candidate => candidate.id === id) ?? null

    if (entry === null) {
      emit({
        type: 'finish',
        reason: { kind: 'error', failure: { message: `trial-models: unknown model ${id}`, code: 'UNKNOWN_MODEL' } },
      })
      for (const chunk of chunks) yield chunk
      return
    }

    let failure
    try {
      await postKiloStreamed({
        base: snapshot.baseUrl || this.baseUrl(),
        body: buildPayload(entry, options ?? {}),
        signal: options?.signal,
        onEvent: payload => sink.push(payload),
      })
      sink.close()
    } catch (error) {
      sink.close()
      failure = error
    }

    const final = chunks.slice()
    final.push({ type: 'usage', usage: sink.usage })
    final.push({
      type: 'finish',
      reason: failure
        ? {
          kind: options?.signal?.aborted === true ? 'aborted' : 'error',
          failure: {
            message: failure?.message ?? String(failure),
            code: failure?.code ?? 'UPSTREAM_ERROR',
            ...(Number.isFinite(failure?.status) ? { status: failure.status } : {}),
          },
        }
        : sink.finishReason(),
    })
    for (const chunk of final) yield chunk
  }
}
