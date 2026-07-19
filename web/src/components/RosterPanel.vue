<script setup lang="ts">
import { useChatStore } from '../stores/chat'
import { avatarFor } from '../lib/avatar'

const store = useChatStore()
</script>

<template>
  <aside
    data-testid="roster"
    class="w-64 flex-col gap-1 overflow-y-auto border-l border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
  >
    <h2 class="mb-2 text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
      In this room — {{ store.members.length }}
    </h2>
    <div
      v-for="member in store.members"
      :key="member.id"
      class="flex items-center gap-3 rounded-xl px-2 py-1.5"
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
        <span v-if="member.id === store.self?.id" class="text-zinc-400">(you)</span>
      </span>
    </div>
  </aside>
</template>
