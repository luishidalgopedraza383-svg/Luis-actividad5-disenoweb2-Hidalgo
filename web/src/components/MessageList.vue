<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { avatarFor } from '../lib/avatar'
import { groupMessages, typingLabel } from '../lib/format'
import { useChatStore } from '../stores/chat'
import MessageBubble from './MessageBubble.vue'

const store = useChatStore()

const container = ref<HTMLElement | null>(null)
const nearBottom = ref(true)
const unseen = ref(0)

const sections = computed(() => groupMessages(store.messages))
const typingText = computed(() => typingLabel(store.typingOthers))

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
        No messages yet — say hi 👋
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
            <img :src="avatarFor(group.avatarSeed)" alt="" class="h-6 w-6 rounded-full" />
            <span class="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {{ group.authorId === store.self?.id ? 'You' : group.authorName }}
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
      ↓ {{ unseen }} new {{ unseen === 1 ? 'message' : 'messages' }}
    </button>

    <div
      class="flex h-6 items-center px-4 text-xs text-zinc-500 dark:text-zinc-400"
      data-testid="typing-indicator"
    >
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
