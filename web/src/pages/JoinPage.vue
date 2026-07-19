<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { LIMITS } from '@vite-chat/shared'
import { avatarFor } from '../lib/avatar'
import { generateRoomId } from '../lib/room-id'
import { useChatStore } from '../stores/chat'
import ThemeToggle from '../components/ThemeToggle.vue'

const route = useRoute()
const router = useRouter()
const store = useChatStore()

const name = ref('')
const room = ref(typeof route.query.room === 'string' ? route.query.room : '')
const busy = ref(false)
const error = ref('')

const avatarPreview = computed(() => avatarFor(name.value || 'anonymous'))
const roomPattern = /^[a-z0-9][a-z0-9-]*$/i

async function submit() {
  error.value = ''
  const trimmedName = name.value.trim()
  if (trimmedName.length === 0) {
    error.value = 'Pick a name first.'
    return
  }
  const targetRoom = (room.value.trim() || generateRoomId()).toLowerCase()
  if (!roomPattern.test(targetRoom) || targetRoom.length > LIMITS.roomIdLength) {
    error.value = 'Room codes may only contain letters, numbers, and dashes.'
    return
  }

  busy.value = true
  try {
    await store.join(targetRoom, trimmedName)
    await router.push({ name: 'room', params: { roomId: targetRoom } })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not join. Try again.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="flex min-h-full flex-1 items-center justify-center p-4">
    <div class="absolute top-4 right-4">
      <ThemeToggle />
    </div>

    <form
      class="w-full max-w-sm rounded-3xl border border-zinc-200 bg-white p-8 shadow-xl shadow-zinc-200/50 dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/30"
      @submit.prevent="submit"
    >
      <div class="mb-6 flex flex-col items-center gap-3 text-center">
        <img
          :src="avatarPreview"
          alt="Your generated avatar"
          class="h-20 w-20 rounded-full ring-4 ring-brand-500/20"
          data-testid="avatar-preview"
        />
        <div>
          <h1 class="text-2xl font-bold tracking-tight">vite-chat</h1>
          <p class="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Pick a name, join a room, start talking.
          </p>
        </div>
      </div>

      <label class="mb-4 block">
        <span class="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">Name</span>
        <input
          v-model="name"
          data-testid="join-name"
          type="text"
          :maxlength="LIMITS.nameLength"
          placeholder="e.g. Jean"
          autocomplete="nickname"
          class="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 dark:border-zinc-700"
        />
      </label>

      <label class="mb-6 block">
        <span class="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Room code
          <span class="font-normal text-zinc-400">(blank = new room)</span>
        </span>
        <input
          v-model="room"
          data-testid="join-room"
          type="text"
          :maxlength="LIMITS.roomIdLength"
          placeholder="e.g. swift-otter-3f9c"
          autocomplete="off"
          spellcheck="false"
          class="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 font-mono text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 dark:border-zinc-700"
        />
      </label>

      <p v-if="error" class="mb-4 text-sm text-red-600 dark:text-red-400" data-testid="join-error">
        {{ error }}
      </p>

      <button
        type="submit"
        data-testid="join-submit"
        :disabled="busy"
        class="w-full rounded-xl bg-brand-600 px-4 py-2.5 font-semibold text-white transition hover:bg-brand-700 focus:ring-2 focus:ring-brand-500/40 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {{ busy ? 'Joining…' : room.trim() ? 'Join room' : 'Create a room' }}
      </button>
    </form>
  </main>
</template>
