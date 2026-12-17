<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { LIMITS } from '@vite-chat/shared'
import { avatarFor } from '../lib/avatar'
import { generateRoomId } from '../lib/room-id'
import { useChatStore } from '../stores/chat'
import BackgroundPicker from '../components/BackgroundPicker.vue'

const route = useRoute()
const router = useRouter()
const store = useChatStore()

const name = ref('')
const room = ref(typeof route.query.room === 'string' ? route.query.room : '')
const busy = ref(false)
const error = ref('')
const showBgPicker = ref(false)

function openBackgroundPicker() {
  showBgPicker.value = true
}

const avatarPreview = computed(() => avatarFor(name.value || 'anonymous'))
const roomPattern = /^[a-z0-9][a-z0-9-]*$/i

async function submit() {
  error.value = ''
  const trimmedName = name.value.trim()
  if (trimmedName.length === 0) {
    error.value = 'Elige un nombre primero.'
    return
  }
  const targetRoom = (room.value.trim() || generateRoomId()).toLowerCase()
  if (!roomPattern.test(targetRoom) || targetRoom.length > LIMITS.roomIdLength) {
    error.value = 'Los códigos de sala solo pueden tener letras, números y guiones.'
    return
  }

  busy.value = true
  try {
    await store.join(targetRoom, trimmedName)
    await router.push({ name: 'room', params: { roomId: targetRoom } })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'No se pudo entrar. Inténtalo de nuevo.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="relative flex min-h-full flex-1 items-center justify-center overflow-hidden p-4">
    <!-- Decorative wash: two muted violet blobs, purely atmospheric -->
    <div aria-hidden="true" class="pointer-events-none absolute inset-0 -z-10">
      <div
        class="absolute -top-28 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-brand-400/25 blur-3xl dark:bg-brand-600/20"
      />
      <div
        class="absolute -right-16 -bottom-20 h-64 w-64 rounded-full bg-brand-300/25 blur-3xl dark:bg-brand-800/25"
      />
    </div>

    <div class="absolute top-4 right-4 z-10">
      <button
        type="button"
        data-testid="bg-picker"
        class="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium transition hover:bg-zinc-100 dark:border-zinc-700 dark:border-zinc-800 dark:hover:bg-zinc-700"
        @click="openBackgroundPicker"
      >
        Fondo
      </button>
    </div>

    <BackgroundPicker v-if="showBgPicker" />

    <form
      class="w-full max-w-sm rounded-3xl border border-white/70 bg-white/85 p-8 shadow-2xl shadow-brand-950/10 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-900/85 dark:shadow-black/40"
      @submit.prevent="submit"
    >
      <div class="mb-6 flex flex-col items-center gap-3 text-center">
        <img
          :src="avatarPreview"
          alt="Tu avatar generado"
          class="h-20 w-20 rounded-full ring-4 ring-brand-500/20 shadow-lg shadow-brand-950/10"
          data-testid="avatar-preview"
        />
        <div>
          <h1 class="text-2xl font-bold tracking-tight">vite-chat</h1>
          <p class="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Elige un nombre, entra a una sala y empieza a hablar.
          </p>
        </div>
        <ul class="flex flex-wrap justify-center gap-1.5 text-[11px] font-medium">
          <li
            class="rounded-full bg-zinc-100 px-2.5 py-1 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
          >
            ⚡ Tiempo real
          </li>
          <li
            class="rounded-full bg-zinc-100 px-2.5 py-1 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
          >
            🖼️ Archivos
          </li>
          <li
            class="rounded-full bg-zinc-100 px-2.5 py-1 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
          >
            ✨ IA local
          </li>
        </ul>
      </div>

      <label class="mb-4 block">
        <span class="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">Nombre</span>
        <input
          v-model="name"
          data-testid="join-name"
          type="text"
          :maxlength="LIMITS.nameLength"
          placeholder="p. ej. Luis"
          autocomplete="nickname"
          class="w-full rounded-xl border border-zinc-300 bg-zinc-50/70 px-3 py-2 outline-none transition focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/30 dark:border-zinc-700 dark:bg-zinc-800/60 dark:focus:bg-zinc-800"
        />
      </label>

      <label class="mb-6 block">
        <span class="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Código de sala
          <span class="font-normal text-zinc-400">(vacío = sala nueva)</span>
        </span>
        <input
          v-model="room"
          data-testid="join-room"
          type="text"
          :maxlength="LIMITS.roomIdLength"
          placeholder="p. ej. swift-otter-3f9c"
          autocomplete="off"
          spellcheck="false"
          class="w-full rounded-xl border border-zinc-300 bg-zinc-50/70 px-3 py-2 font-mono text-sm outline-none transition focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/30 dark:border-zinc-700 dark:bg-zinc-800/60 dark:focus:bg-zinc-800"
        />
      </label>

      <p v-if="error" class="mb-4 text-sm text-red-600 dark:text-red-400" data-testid="join-error">
        {{ error }}
      </p>

      <button
        type="submit"
        data-testid="join-submit"
        :disabled="busy"
        class="w-full rounded-xl bg-brand-600 px-4 py-2.5 font-semibold text-white shadow-lg shadow-brand-600/25 transition hover:bg-brand-700 hover:shadow-brand-600/35 focus:ring-2 focus:ring-brand-500/40 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {{ busy ? 'Entrando…' : room.trim() ? 'Entrar a la sala' : 'Crear una sala' }}
      </button>
    </form>
  </main>
</template>
