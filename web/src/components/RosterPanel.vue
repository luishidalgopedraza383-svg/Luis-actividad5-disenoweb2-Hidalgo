<script setup lang="ts">
import { useChatStore } from '../stores/chat'
import { avatarFor } from '../lib/avatar'
import AiAvatar from './AiAvatar.vue'

const store = useChatStore()
</script>

<template>
  <aside
    data-testid="roster"
    class="w-64 flex-col gap-1 overflow-y-auto border-l border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
  >
    <h2
      class="mb-2 flex items-center justify-between text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400"
    >
      En esta sala
      <span
        class="rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
      >
        {{ store.members.length }}
      </span>
    </h2>
    <div
      v-for="member in store.members"
      :key="member.id"
      class="flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
      data-testid="roster-member"
    >
      <span class="relative">
        <img :src="avatarFor(member.avatarSeed)" alt="" class="h-8 w-8 rounded-full" />
        <span
          class="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-zinc-900"
        />
      </span>
      <span class="truncate text-sm">
        {{ member.name }}
        <span v-if="member.id === store.self?.id" class="text-zinc-400">(tú)</span>
      </span>
    </div>

    <!-- The assistant never joins the roster; it gets its own block so the
         panel does not overstate how many people are actually here. -->
    <div class="mt-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
      <h3
        class="mb-2 text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400"
      >
        Asistente
      </h3>
      <div class="flex items-center gap-3 rounded-xl px-2 py-1.5">
        <span class="relative">
          <AiAvatar class="h-8 w-8" />
          <span
            class="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-zinc-900"
          />
        </span>
        <span class="min-w-0">
          <span class="block truncate text-sm font-medium text-zinc-700 dark:text-zinc-200">
            Asistente IA
          </span>
          <span class="block text-[11px] text-zinc-400 dark:text-zinc-500">
            Ollama local · siempre disponible
          </span>
        </span>
      </div>
    </div>
  </aside>
</template>
