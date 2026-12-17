<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useChatStore } from '../stores/chat'

const store = useChatStore()

const draft = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

/** When on, everything typed goes to the local Ollama assistant. */
const aiMode = ref(false)

/** `@ia`, `@ai` or `@ollama` address the assistant even with the toggle off. */
const AI_PREFIX = /^@(?:ia|ai|ollama)\s+/i

const placeholder = computed(() =>
  aiMode.value
    ? 'Pregunta a la IA local (Ollama)…  (Enter para enviar)'
    : 'Escribe un mensaje…  (Enter para enviar, Shift+Enter para una línea nueva)',
)

// Throttle typing:start (the server also expires stale indicators).
const TYPING_PING_MS = 1500
const TYPING_IDLE_MS = 2000
let lastTypingPing = 0
let idleTimer: ReturnType<typeof setTimeout> | undefined

function onInput() {
  const now = Date.now()
  if (draft.value.length > 0 && now - lastTypingPing > TYPING_PING_MS) {
    lastTypingPing = now
    store.startTyping()
  }
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = setTimeout(() => {
    lastTypingPing = 0
    store.stopTyping()
  }, TYPING_IDLE_MS)
}

async function send() {
  const raw = draft.value
  if (raw.trim().length === 0) return
  const toAssistant = aiMode.value || AI_PREFIX.test(raw)
  const text = AI_PREFIX.test(raw) ? raw.replace(AI_PREFIX, '') : raw
  if (text.trim().length === 0) return // just "@ia" with nothing after it

  draft.value = ''
  lastTypingPing = 0
  if (idleTimer) clearTimeout(idleTimer)
  const delivered = toAssistant ? await store.askAI(text) : await store.sendText(text)
  if (!delivered) draft.value = raw // don't lose the draft on failure
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    void send()
  }
}

async function onFilePicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await store.sendFile(file)
}

onBeforeUnmount(() => {
  if (idleTimer) clearTimeout(idleTimer)
})
</script>

<template>
  <form
    class="flex items-end gap-2 border-t border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
    @submit.prevent="send"
  >
    <button
      type="button"
      data-testid="attach-button"
      :disabled="store.uploading"
      :aria-label="store.uploading ? 'Subiendo…' : 'Adjuntar un archivo'"
      class="rounded-xl border border-zinc-300 p-2 transition hover:bg-zinc-100 disabled:animate-pulse disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-zinc-800"
      @click="fileInput?.click()"
    >
      <svg
        class="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path
          d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"
        />
      </svg>
    </button>
    <input
      ref="fileInput"
      type="file"
      class="hidden"
      data-testid="file-input"
      @change="onFilePicked"
    />

    <button
      type="button"
      data-testid="ai-toggle"
      :aria-pressed="aiMode"
      aria-label="Preguntar al asistente de IA local"
      class="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition"
      :class="
        aiMode
          ? 'border-brand-300 bg-brand-50 text-brand-700 shadow-sm ring-2 ring-brand-500/25 dark:border-brand-600 dark:bg-brand-950/60 dark:text-brand-200'
          : 'border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800'
      "
      @click="aiMode = !aiMode"
    >
      <svg
        viewBox="0 0 12 12"
        aria-hidden="true"
        class="h-3 w-3"
        :class="aiMode ? 'text-brand-500' : 'text-zinc-400 dark:text-zinc-500'"
        fill="currentColor"
      >
        <path
          d="M6 0c.6 3 2.4 4.8 5.4 5.4C8.4 6 6.6 7.8 6 12c-.6-4.2-2.4-6-5.4-6.6C3.6 4.8 5.4 3 6 0Z"
        />
      </svg>
      IA
    </button>

    <textarea
      v-model="draft"
      data-testid="composer-input"
      rows="1"
      :placeholder="placeholder"
      class="max-h-40 min-h-[42px] flex-1 resize-y rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 dark:border-zinc-700"
      @input="onInput"
      @keydown="onKeydown"
    />

    <button
      type="submit"
      data-testid="composer-send"
      :disabled="draft.trim().length === 0"
      aria-label="Enviar mensaje"
      class="rounded-xl bg-brand-600 p-2 text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <svg
        class="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="m22 2-7 20-4-9-9-4z" />
        <path d="M22 2 11 13" />
      </svg>
    </button>
  </form>
</template>
