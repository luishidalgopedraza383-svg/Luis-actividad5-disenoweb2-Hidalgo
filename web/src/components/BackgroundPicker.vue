<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { THEMES, applyTheme, storedThemeId } from '../lib/themes'

const open = ref(false)
const current = ref(storedThemeId())
const currentName = computed(() => THEMES.find((theme) => theme.id === current.value)?.name ?? '')

function choose(id: string): void {
  applyTheme(id)
  current.value = id
  open.value = false
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false
}

window.addEventListener('keydown', onKeydown)
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="relative">
    <!-- Click-away layer while the menu is open -->
    <div v-if="open" class="fixed inset-0 z-10" aria-hidden="true" @click="open = false" />

    <button
      type="button"
      data-testid="background-picker"
      :aria-expanded="open"
      aria-haspopup="menu"
      aria-label="Elegir fondo de pantalla"
      :title="`Fondo: ${currentName}`"
      class="relative z-20 rounded-xl border border-white/70 bg-white/85 p-1.5 shadow-sm backdrop-blur transition hover:bg-white"
      @click="open = !open"
    >
      <svg
        class="h-5 w-5 text-brand-600"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path
          d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.83-.44-1.12-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.56-2.5 5.56-5.55C21.97 6.01 17.46 2 12 2Z"
        />
        <circle cx="13.5" cy="6.5" r="0.9" />
        <circle cx="17.5" cy="10.5" r="0.9" />
        <circle cx="8.5" cy="7.5" r="0.9" />
        <circle cx="6.5" cy="12.5" r="0.9" />
      </svg>
    </button>

    <div
      v-if="open"
      role="menu"
      aria-label="Fondos"
      class="absolute top-full right-0 z-20 mt-2 w-60 rounded-2xl border border-white/70 bg-white/95 p-2 shadow-2xl shadow-black/30 backdrop-blur"
    >
      <p class="px-2 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
        Fondo
      </p>
      <button
        v-for="theme in THEMES"
        :key="theme.id"
        type="button"
        role="menuitemradio"
        :aria-checked="current === theme.id"
        :data-testid="`bg-${theme.id}`"
        class="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left text-sm text-zinc-700 transition hover:bg-zinc-100"
        :class="current === theme.id ? 'bg-zinc-100 font-semibold' : ''"
        @click="choose(theme.id)"
      >
        <span
          class="h-6 w-6 shrink-0 rounded-full ring-1 ring-black/10"
          :style="{ backgroundImage: theme.swatch }"
          aria-hidden="true"
        />
        <span class="min-w-0 flex-1 truncate">{{ theme.name }}</span>
        <svg
          v-if="current === theme.id"
          class="h-4 w-4 shrink-0 text-brand-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </button>
    </div>
  </div>
</template>
