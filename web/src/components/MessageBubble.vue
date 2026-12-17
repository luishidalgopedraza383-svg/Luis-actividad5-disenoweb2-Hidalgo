<script setup lang="ts">
import { computed } from 'vue'
import { AI_USER, type ChatMessage } from '@vite-chat/shared'
import { formatBytes, formatTime } from '../lib/format'
import { useChatStore } from '../stores/chat'

const props = defineProps<{
  message: ChatMessage
  isOwn: boolean
  isFirstOfGroup: boolean
}>()

const store = useChatStore()

const QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '😮', '🙏']

const isImage = computed(() => props.message.attachment?.mimeType.startsWith('image/') ?? false)

/** The assistant renders as a soft card rather than a plain chat bubble. */
const isAi = computed(() => props.message.authorId === AI_USER.id)

const reactionEntries = computed(() =>
  Object.entries(props.message.reactions).map(([emoji, userIds]) => ({
    emoji,
    count: userIds.length,
    mine: store.self ? userIds.includes(store.self.id) : false,
  })),
)
</script>

<template>
  <div class="group relative" :class="isOwn ? 'flex justify-end' : ''" data-testid="message">
    <div class="max-w-[85%] sm:max-w-[70%]" :class="isOwn ? 'items-end' : ''">
      <div
        class="relative rounded-2xl text-sm break-words whitespace-pre-wrap shadow-sm"
        :class="[
          isOwn
            ? 'rounded-br-md bg-brand-600 px-3.5 py-2 text-white'
            : isAi
              ? 'ai-bubble animate-msg-in rounded-bl-md border border-brand-100 px-4 py-2.5 leading-7 text-zinc-700 dark:border-brand-800/70 dark:text-zinc-200'
              : 'rounded-bl-md bg-white px-3.5 py-2 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100',
          isFirstOfGroup ? '' : isOwn ? 'rounded-tr-md' : 'rounded-tl-md',
        ]"
      >
        <!-- Slim accent edge marking assistant output -->
        <span
          v-if="isAi"
          aria-hidden="true"
          class="absolute inset-y-2.5 left-0 w-[3px] rounded-full bg-brand-500/70 dark:bg-brand-400/60"
        />
        <template v-if="message.attachment">
          <a
            v-if="isImage"
            :href="message.attachment.url"
            target="_blank"
            rel="noopener"
            class="block"
          >
            <img
              :src="message.attachment.url"
              :alt="message.attachment.name"
              class="max-h-64 max-w-full rounded-lg"
              loading="lazy"
              data-testid="attachment-image"
            />
          </a>
          <a
            v-else
            :href="message.attachment.url"
            :download="message.attachment.name"
            data-testid="attachment-file"
            class="flex items-center gap-2 rounded-lg px-1 py-0.5 underline-offset-2 hover:underline"
          >
            <svg
              class="h-5 w-5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
              <path d="M13 2v7h7" />
            </svg>
            <span class="min-w-0">
              <span class="block truncate font-medium">{{ message.attachment.name }}</span>
              <span class="block text-xs opacity-75">{{
                formatBytes(message.attachment.size)
              }}</span>
            </span>
          </a>
          <p v-if="message.text" class="mt-1.5">{{ message.text }}</p>
        </template>
        <template v-else>{{ message.text }}</template>

        <span
          class="ml-2 inline-block align-baseline text-[10px] tabular-nums opacity-60 select-none"
        >
          {{ formatTime(message.sentAt) }}
        </span>
      </div>

      <!-- Reaction chips -->
      <div
        v-if="reactionEntries.length > 0"
        class="mt-1 flex flex-wrap gap-1"
        :class="isOwn ? 'justify-end' : ''"
      >
        <button
          v-for="entry in reactionEntries"
          :key="entry.emoji"
          type="button"
          data-testid="reaction-chip"
          class="rounded-full border px-2 py-0.5 text-xs transition"
          :class="
            entry.mine
              ? 'border-brand-400 bg-brand-100 dark:border-brand-600 dark:bg-brand-950'
              : 'border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700'
          "
          @click="store.react(message.id, entry.emoji)"
        >
          {{ entry.emoji }} {{ entry.count }}
        </button>
      </div>
    </div>

    <!-- Hover reaction palette -->
    <div
      class="pointer-events-none absolute -top-4 z-10 flex gap-0.5 rounded-full border border-zinc-200 bg-white p-1 opacity-0 shadow-md transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 dark:border-zinc-700 dark:bg-zinc-800"
      :class="isOwn ? 'right-2' : 'left-2'"
      data-testid="reaction-palette"
    >
      <button
        v-for="emoji in QUICK_REACTIONS"
        :key="emoji"
        type="button"
        :data-testid="`react-${emoji}`"
        :aria-label="`Reaccionar con ${emoji}`"
        class="rounded-full px-1 text-sm transition hover:scale-125"
        @click="store.react(message.id, emoji)"
      >
        {{ emoji }}
      </button>
    </div>
  </div>
</template>
