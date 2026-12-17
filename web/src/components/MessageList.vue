<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { AI_USER } from '@vite-chat/shared'
import { avatarFor } from '../lib/avatar'
import { groupMessages, typingLabel } from '../lib/format'
import { useChatStore } from '../stores/chat'
import MessageBubble from './MessageBubble.vue'
import AiAvatar from './AiAvatar.vue'

const store = useChatStore()

const container = ref<HTMLElement | null>(null)
const nearBottom = ref(true)
const unseen = ref(0)

const sections = computed(() => groupMessages(store.messages))
/** Humans only — the assistant gets its own, richer indicator. */
const typingText = computed(() =>
  typingLabel(store.typingOthers.filter((name) => name !== AI_USER.name)),
)
const aiTyping = computed(() => store.typing.some((entry) => entry.id === AI_USER.id))

const NEAR_BOTTOM_PX = 120

function onScroll() {
  const el = container.value
  if (!el) return
  nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
  if (nearBottom.value) unseen.value = 0
}

function scrollToBottom(behavior: ScrollBehavior = 'smooth') {
  const el = container.value
  if (!el) return
  el.scrollTo({ top: el.scrollHeight, behavior })
  unseen.value = 0
}

// Smart autoscroll: follow the conversation while the user is at the bottom;
// otherwise count what they missed and offer a jump-down pill.
watch(
  () => store.messages.length,
  async (length, previous) => {
    if (length <= previous) return
    const latest = store.messages[length - 1]
    const isOwn = latest?.authorId === store.self?.id
    await nextTick()
    if (isOwn || nearBottom.value) {
      scrollToBottom(isOwn ? 'smooth' : 'auto')
    } else {
      unseen.value += length - previous
    }
  },
)

// First render with history: jump straight to the latest messages.
watch(
  container,
  async (el) => {
    if (el) {
      await nextTick()
      scrollToBottom('auto')
    }
  },
  { immediate: true },
)
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col">
    <div
      ref="container"
      data-testid="message-list"
      class="flex-1 overflow-y-auto scroll-smooth px-4 py-4"
      @scroll.passive="onScroll"
    >
      <p
        v-if="store.messages.length === 0"
        class="mt-10 text-center text-sm text-zinc-400 dark:text-zinc-500"
        data-testid="empty-state"
      >
        Aún no hay mensajes — saluda 👋
        <span class="mt-1.5 block text-xs">
          o escribe
          <span class="font-semibold text-brand-600 dark:text-brand-400">@ia</span>
          para preguntarle al asistente local
        </span>
      </p>

      <template v-for="section in sections" :key="section.dayKey">
        <div class="my-4 flex items-center gap-3" data-testid="day-separator">
          <div class="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
          <span class="text-xs font-medium text-zinc-400 dark:text-zinc-500">
            {{ section.label }}
          </span>
          <div class="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
        </div>

        <div
          v-for="group in section.groups"
          :key="group.messages[0]!.id"
          class="mb-3"
          data-testid="message-group"
        >
          <div
            class="mb-1 flex items-center gap-2"
            :class="group.authorId === store.self?.id ? 'flex-row-reverse' : ''"
          >
            <AiAvatar
              v-if="group.authorId === AI_USER.id"
              class="h-6 w-6 rounded-full ring-2 ring-brand-200 dark:ring-brand-800"
            />
            <img v-else :src="avatarFor(group.avatarSeed)" alt="" class="h-6 w-6 rounded-full" />
            <span
              class="text-xs font-semibold"
              :class="
                group.authorId === AI_USER.id
                  ? 'text-zinc-700 dark:text-zinc-200'
                  : 'text-zinc-600 dark:text-zinc-300'
              "
            >
              {{ group.authorId === store.self?.id ? 'Tú' : group.authorName }}
            </span>
            <span
              v-if="group.authorId === AI_USER.id"
              data-testid="ai-badge"
              class="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-brand-700 ring-1 ring-brand-200/70 dark:bg-brand-950/60 dark:text-brand-200 dark:ring-brand-700/70"
            >
              <svg viewBox="0 0 12 12" aria-hidden="true" class="h-2.5 w-2.5" fill="currentColor">
                <path
                  d="M6 0c.6 3 2.4 4.8 5.4 5.4C8.4 6 6.6 7.8 6 12c-.6-4.2-2.4-6-5.4-6.6C3.6 4.8 5.4 3 6 0Z"
                />
              </svg>
              IA · Ollama local
            </span>
          </div>
          <div class="flex flex-col gap-0.5">
            <MessageBubble
              v-for="(message, index) in group.messages"
              :key="message.id"
              :message="message"
              :is-own="group.authorId === store.self?.id"
              :is-first-of-group="index === 0"
            />
          </div>
        </div>
      </template>
    </div>

    <button
      v-if="unseen > 0"
      type="button"
      data-testid="new-messages-pill"
      class="absolute bottom-16 left-1/2 z-10 -translate-x-1/2 rounded-full bg-brand-600 px-4 py-1.5 text-sm font-medium text-white shadow-lg transition hover:bg-brand-700"
      @click="scrollToBottom()"
    >
      ↓ {{ unseen }} mensaje{{ unseen === 1 ? '' : 's' }} nuevo{{ unseen === 1 ? '' : 's' }}
    </button>

    <div
      class="flex min-h-6 flex-wrap items-center gap-2 px-4 py-1 text-xs text-zinc-500 dark:text-zinc-400"
      data-testid="typing-indicator"
    >
      <!-- Assistant "thinking" state: a small card instead of plain text -->
      <span
        v-if="aiTyping"
        data-testid="ai-typing"
        class="inline-flex items-center gap-2 rounded-full border border-brand-100 bg-white px-2.5 py-1 text-brand-700 shadow-sm dark:border-brand-800/70 dark:bg-zinc-900 dark:text-brand-200"
      >
        <AiAvatar class="h-4 w-4" />
        <span>Asistente IA está pensando</span>
        <span class="flex gap-0.5">
          <span class="animate-typing-dot inline-block h-1 w-1 rounded-full bg-current" />
          <span
            class="animate-typing-dot inline-block h-1 w-1 rounded-full bg-current [animation-delay:0.15s]"
          />
          <span
            class="animate-typing-dot inline-block h-1 w-1 rounded-full bg-current [animation-delay:0.3s]"
          />
        </span>
      </span>

      <template v-if="typingText">
        <span>{{ typingText }}</span>
        <span class="ml-1 flex gap-0.5">
          <span class="animate-typing-dot inline-block h-1 w-1 rounded-full bg-current" />
          <span
            class="animate-typing-dot inline-block h-1 w-1 rounded-full bg-current [animation-delay:0.15s]"
          />
          <span
            class="animate-typing-dot inline-block h-1 w-1 rounded-full bg-current [animation-delay:0.3s]"
          />
        </span>
      </template>
    </div>
  </div>
</template>
