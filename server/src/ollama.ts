import { AI_USER, LIMITS, type ChatMessage } from '@vite-chat/shared'

/** Local Ollama daemon. Point OLLAMA_URL elsewhere for a remote instance. */
const OLLAMA_URL = (process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434').replace(/\/+$/, '')
/** Chat model pulled on this machine (`ollama list`). Overridable per deploy. */
const OLLAMA_MODEL = process.env.OLLAMA_MODEL ?? 'qwen2.5:1.5b'

/** A local 1.5B model answers in seconds; anything longer is a stuck daemon. */
const REQUEST_TIMEOUT_MS = 60_000
/** How much of the room's recent history the model gets as context. */
const CONTEXT_MESSAGES = 12
/** Tool round-trips allowed per question (question → wiki → answer is one). */
const MAX_TOOL_ROUNDS = 3
const WIKI_TIMEOUT_MS = 10_000

const SYSTEM_PROMPT = [
  'Eres "Asistente IA", el bot de una sala de chat en tiempo real.',
  'Responde siempre en el idioma en el que te preguntan (en español si te preguntan en español).',
  'Esto es un chat, no un documento: sé breve y concreto, como máximo dos párrafos cortos.',
  'Para datos concretos (años, fechas, cifras, personas, lugares, juegos, películas) llama a la',
  'herramienta buscar_wikipedia en lugar de responder de memoria — un modelo pequeño recuerda mal,',
  'Wikipedia no. Si la herramienta no encuentra nada, di claramente que no lo sabes.',
  'Nunca inventes datos.',
].join(' ')

export type ChatRole = 'system' | 'user' | 'assistant' | 'tool'

export interface OllamaMessage {
  role: ChatRole
  content: string
  tool_call_id?: string
  /** Present on the assistant turn that requested the tool calls. */
  tool_calls?: ToolCall[]
}

interface ToolCall {
  id?: string
  function: { name: string; arguments: unknown }
}

interface OllamaChatResponse {
  message?: { content?: string; tool_calls?: ToolCall[] }
  error?: string
}

/** Anything the model cannot deliver; the message is shown to the room. */
export class OllamaError extends Error {}

/**
 * Turn the room's recent history plus the new question into the message list
 * sent to Ollama. Pass the history as it was *before* the question was added
 * to the room, otherwise the model sees the question twice.
 */
export function buildMessages(question: string, history: ChatMessage[]): OllamaMessage[] {
  const messages: OllamaMessage[] = [{ role: 'system', content: SYSTEM_PROMPT }]
  for (const entry of history.slice(-CONTEXT_MESSAGES)) {
    const content = entry.text?.trim()
    if (!content) continue // attachments carry no text for the model
    messages.push({ role: entry.authorId === AI_USER.id ? 'assistant' : 'user', content })
  }
  messages.push({ role: 'user', content: question })
  return messages
}

/** Single tool: look an article up on Wikipedia so facts are not invented. */
export const WIKI_TOOL = {
  type: 'function',
  function: {
    name: 'buscar_wikipedia',
    description:
      'Busca un artículo en Wikipedia y devuelve su resumen. Úsala siempre que te pregunten ' +
      'datos concretos: años de lanzamiento, fechas, cifras, personas, países, juegos, películas.',
    parameters: {
      type: 'object',
      properties: {
        consulta: { type: 'string', description: 'Término a buscar, p. ej. "Atomic Heart"' },
        idioma: {
          type: 'string',
          enum: ['es', 'en'],
          description: 'Idioma de Wikipedia. "es" por defecto, "en" si es un tema anglosajón.',
        },
      },
      required: ['consulta'],
    },
  },
} as const

function asObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object') return value as Record<string, unknown>
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value)
      if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>
    } catch {
      /* fall through */
    }
  }
  return {}
}

/**
 * Fetch a Wikipedia summary. Falls back to a search when the exact title does
 * not exist, because models rarely guess the canonical article title.
 */
export async function searchWikipedia(query: string, lang = 'es'): Promise<string> {
  const host = lang === 'en' ? 'en.wikipedia.org' : 'es.wikipedia.org'
  const clean = query.trim().slice(0, 200)
  if (clean.length === 0) return 'Falta el término de búsqueda.'

  const get = async (url: string): Promise<Response> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), WIKI_TIMEOUT_MS)
    try {
      return await fetch(url, { signal: controller.signal })
    } finally {
      clearTimeout(timer)
    }
  }

  try {
    const direct = await get(
      `https://${host}/api/rest_v1/page/summary/${encodeURIComponent(clean)}`,
    )
    if (direct.ok) {
      const data = (await direct.json()) as { title?: string; extract?: string }
      if (data.extract) return `${data.title ?? clean}: ${data.extract}`.slice(0, 2000)
    }

    const search = await get(
      `https://${host}/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=1&srsearch=${encodeURIComponent(clean)}`,
    )
    if (search.ok) {
      const data = (await search.json()) as { query?: { search?: { title?: string }[] } }
      const title = data.query?.search?.[0]?.title
      if (title) {
        const summary = await get(
          `https://${host}/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
        )
        if (summary.ok) {
          const body = (await summary.json()) as { title?: string; extract?: string }
          if (body.extract) return `${body.title ?? title}: ${body.extract}`.slice(0, 2000)
        }
      }
    }
    return `No encontré nada en Wikipedia sobre "${clean}".`
  } catch {
    return `No pude consultar Wikipedia para "${clean}".`
  }
}

/** Run one tool call and hand the text back to the model. */
export async function runTool(name: string, args: unknown): Promise<string> {
  if (name !== 'buscar_wikipedia') return `Herramienta desconocida: ${name}`
  const input = asObject(args)
  const query = typeof input.consulta === 'string' ? input.consulta : ''
  const lang = input.idioma === 'en' ? 'en' : 'es'
  return searchWikipedia(query, lang)
}

async function callOllama(messages: OllamaMessage[]): Promise<OllamaChatResponse> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages,
        tools: [WIKI_TOOL],
        stream: false,
      }),
      signal: controller.signal,
    })
    if (!response.ok) {
      throw new OllamaError(`Ollama respondió con ${response.status}. ¿Está arrancado?`)
    }
    const data = (await response.json()) as OllamaChatResponse
    if (data.error) throw new OllamaError(data.error)
    return data
  } catch (error) {
    if (error instanceof OllamaError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new OllamaError('Ollama tardó demasiado en responder.')
    }
    throw new OllamaError('No se pudo contactar con Ollama local.')
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Ask the local model and return its answer, capped at the shared message
 * limit so the reply always fits in a chat bubble.
 *
 * The model may call tools first (Wikipedia lookup); those round-trips happen
 * here so the caller only ever sees the final text.
 */
export async function askOllama(question: string, history: ChatMessage[]): Promise<string> {
  const messages = buildMessages(question, history)

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const data = await callOllama(messages)
    const toolCalls = data.message?.tool_calls ?? []

    if (toolCalls.length === 0) {
      const content = data.message?.content?.trim()
      if (!content) throw new OllamaError('El modelo no devolvió texto.')
      return content.slice(0, LIMITS.messageLength)
    }

    // Keep the assistant turn (with its calls) in context, then answer each
    // call the way the API expects: one `tool` message per call.
    messages.push({
      role: 'assistant',
      content: data.message?.content ?? '',
      tool_calls: toolCalls,
    })
    for (const call of toolCalls) {
      const output = await runTool(call.function.name, call.function.arguments)
      messages.push({
        role: 'tool',
        content: output,
        ...(call.id ? { tool_call_id: call.id } : {}),
      })
    }
  }

  throw new OllamaError('El modelo se quedó llamando herramientas sin concluir.')
}

/** Exposed for diagnostics (`/healthz`) and tests. */
export const ollamaConfig = {
  url: OLLAMA_URL,
  model: OLLAMA_MODEL,
  timeoutMs: REQUEST_TIMEOUT_MS,
} as const
