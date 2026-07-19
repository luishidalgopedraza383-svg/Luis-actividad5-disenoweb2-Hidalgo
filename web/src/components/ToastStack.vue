<script setup lang="ts">
import { useChatStore } from '../stores/chat'

const store = useChatStore()

const KIND_CLASSES: Record<string, string> = {
  join: 'border-emerald-300 dark:border-emerald-800',
  leave: 'border-zinc-300 dark:border-zinc-700',
  error: 'border-red-300 dark:border-red-800',
  info: 'border-brand-300 dark:border-brand-800',
}
</script>

<template>
  <div
    class="pointer-events-none fixed top-4 left-1/2 z-50 flex w-full max-w-xs -translate-x-1/2 flex-col gap-2"
  >
    <div
      v-for="toast in store.toasts"
      :key="toast.id"
      data-testid="toast"
      class="animate-toast-in rounded-xl border bg-white px-4 py-2 text-sm shadow-lg dark:bg-zinc-900"
      :class="KIND_CLASSES[toast.kind]"
    >
      {{ toast.text }}
    </div>
  </div>
</template>
