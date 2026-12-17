import { afterEach, describe, expect, it, vi } from 'vitest'
import { AI_USER, LIMITS, type ChatMessage } from '@vite-chat/shared'
import { askOllama, buildMessages, OllamaError, runTool, searchWikipedia } from '../src/ollama.js'

function message(id: string, text?: string, authorId = 'alice'): ChatMessage {
  return {
    id,
    roomId: 'lobby',
    authorId,
    authorName: authorId,
    avatarSeed: authorId,
    ...(text !== undefined ? { text } : {}),
    sentAt: 0,
    reactions: {},
  }
}

describe('buildMessages', () => {
  it('starts with the system prompt and ends with the new question', () => {
    const messages = buildMessages('¿Qué hora es?', [message('1', 'hola')])
    expect(messages[0]?.role).toBe('system')
    expect(messages.at(-1)).toEqual({ role: 'user', content: '¿Qué hora es?' })
    expect(messages).toHaveLength(3)
  })

  it('maps the assistant to the assistant role and everyone else to user', () => {
    const messages = buildMessages('sigue', [
      message('1', 'pregunta'),
      message('2', 'respuesta', AI_USER.id),
    ])
    expect(messages[1]).toEqual({ role: 'user', content: 'pregunta' })
    expect(messages[2]).toEqual({ role: 'assistant', content: 'respuesta' })
  })

  it('skips messages without text (attachments carry nothing to model)', () => {
    const messages = buildMessages('hola', [message('1'), message('2', ' visible ')])
    expect(messages.map((entry) => entry.content)).not.toContain('')
    expect(messages[1]).toEqual({ role: 'user', content: 'visible' })
  })

  it('limits the context window to the most recent messages', () => {
    const history = Array.from({ length: 20 }, (_, index) => message(String(index), `msg ${index}`))
    const messages = buildMessages('nueva', history)
    // system + last 12 history entries + the question
    expect(messages).toHaveLength(14)
    expect(messages[1]).toEqual({ role: 'user', content: 'msg 8' })
    expect(messages.at(-2)).toEqual({ role: 'user', content: 'msg 19' })
  })
})

describe('askOllama', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns the model answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: { content: '  respuesta del modelo  ' } })),
      ),
    )
    await expect(askOllama('hola', [])).resolves.toBe('respuesta del modelo')
  })

  it('caps the answer at the shared message limit', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ message: { content: 'x'.repeat(5000) } }))),
    )
    const answer = await askOllama('hola', [])
    expect(answer).toHaveLength(LIMITS.messageLength)
  })

  it('reports an unreachable daemon as an OllamaError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      }),
    )
    await expect(askOllama('hola', [])).rejects.toBeInstanceOf(OllamaError)
    await expect(askOllama('hola', [])).rejects.toThrow(/Ollama local/)
  })

  it('surfaces a non-2xx response instead of a model answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 404 })),
    )
    await expect(askOllama('hola', [])).rejects.toThrow(/404/)
  })
})

describe('askOllama tool loop', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('consults Wikipedia when the model asks for a tool, then answers', async () => {
    let chatCalls = 0
    const fetchMock = vi.fn(
      async (input: string | URL | Request, _init?: RequestInit): Promise<Response> => {
        if (String(input).includes('wikipedia.org')) {
          return new Response(
            JSON.stringify({
              title: 'Atomic Heart',
              extract: 'Videojuego lanzado el 21 de febrero de 2023.',
            }),
          )
        }
        chatCalls += 1
        if (chatCalls === 1) {
          return new Response(
            JSON.stringify({
              message: {
                tool_calls: [
                  {
                    id: 'c1',
                    function: { name: 'buscar_wikipedia', arguments: { consulta: 'Atomic Heart' } },
                  },
                ],
              },
            }),
          )
        }
        return new Response(
          JSON.stringify({ message: { content: 'Salió el 21 de febrero de 2023.' } }),
        )
      },
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(askOllama('¿Cuándo salió Atomic Heart?', [])).resolves.toBe(
      'Salió el 21 de febrero de 2023.',
    )

    const chatBodies = fetchMock.mock.calls
      .filter(([url]) => String(url).includes('/api/chat'))
      .map(
        ([, init]) =>
          JSON.parse(String(init?.body)) as {
            messages: { role: string; content: string }[]
            tools: unknown[]
          },
      )
    expect(chatBodies).toHaveLength(2)
    expect(chatBodies[0]?.tools).toHaveLength(1)
    expect(
      chatBodies[1]?.messages.some(
        (entry) => entry.role === 'tool' && entry.content.includes('2023'),
      ),
    ).toBe(true)
  })

  it('stops asking for tools after the round limit instead of looping forever', async () => {
    const fetchMock = vi.fn(async (input?: string | URL | Request): Promise<Response> => {
      void input
      return new Response(
        JSON.stringify({
          message: {
            tool_calls: [{ function: { name: 'buscar_wikipedia', arguments: { consulta: 'x' } } }],
          },
        }),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(askOllama('hola', [])).rejects.toThrow(/sin concluir/)
    // one system build + three tool rounds of wiki lookups
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/chat'))).toHaveLength(
      3,
    )
  })
})

describe('searchWikipedia', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns the summary of the exact title', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ title: 'Atomic Heart', extract: 'Juego de 2023.' })),
      ),
    )
    await expect(searchWikipedia('Atomic Heart')).resolves.toContain('2023')
  })

  it('falls back to a search when the title does not exist', async () => {
    let call = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (): Promise<Response> => {
        call += 1
        if (call === 1) return new Response('missing', { status: 404 })
        if (call === 2) {
          return new Response(
            JSON.stringify({ query: { search: [{ title: 'Atomic Heart (videojuego)' }] } }),
          )
        }
        return new Response(
          JSON.stringify({ title: 'Atomic Heart (videojuego)', extract: 'Lanzado en 2023.' }),
        )
      }),
    )
    await expect(searchWikipedia('atomic heart')).resolves.toContain('2023')
  })

  it('never throws when the network fails — it tells the model instead', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline')
      }),
    )
    await expect(searchWikipedia('x')).resolves.toContain('No pude consultar')
  })
})

describe('runTool', () => {
  it('answers unknown tools with an explanation instead of crashing', async () => {
    await expect(runTool('herramienta_rara', {})).resolves.toContain('desconocida')
  })
})
