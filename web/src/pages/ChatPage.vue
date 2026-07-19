<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useChatStore } from '../stores/chat'
import MessageList from '../components/MessageList.vue'
import MessageComposer from '../components/MessageComposer.vue'
import RosterPanel from '../components/RosterPanel.vue'
import ThemeToggle from '../components/ThemeToggle.vue'

const props = defineProps<{ roomId: string }>()

const router = useRouter()
const store = useChatStore()
const rosterOpen = ref(false)

// Deep links land here without a name: bounce to the join page with the
// room prefilled so the invite still works.
if (!store.joined) {
  void router.replace({ name: 'join', query: { room: props.roomId } })
}

// Leaving the page tears the socket down — connections cannot outlive the UI.
onBeforeUnmount(() => {
  store.leave()
})

async function copyInvite() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    store.pushToast('Invite link copied', 'info')
  } catch {
    store.pushToast(`Invite link: ${window.location.href}`, 'info')
  }
}

function leaveRoom() {
  void router.push({ name: 'join' })
}
</script>

<template>
  <div v-if="store.joined" class="flex h-full min-h-0 flex-1 flex-col">
    <header
      class="flex items-center gap-2 border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div class="min-w-0 flex-1">
        <h1 class="truncate font-semibold" data-testid="room-code">#{{ store.roomId }}</h1>
        <p class="text-xs text-zinc-500 dark:text-zinc-400" data-testid="member-count">
          {{ store.members.length }} online
        </p>
      </div>

      <span
        v-if="store.connection === 'reconnecting'"
        data-testid="reconnecting"
        class="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
      >
        Reconnecting…
      </span>

      <button
        type="button"
        data-testid="copy-invite"
        class="rounded-xl border border-zinc-300 px-3 py-1.5 text-sm font-medium transition hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
        @click="copyInvite"
      >
        Copy invite
      </button>
      <button
        type="button"
        data-testid="toggle-roster"
        class="rounded-xl border border-zinc-300 px-3 py-1.5 text-sm font-medium transition hover:bg-zinc-100 md:hidden dark:border-zinc-700 dark:hover:bg-zinc-800"
        @click="rosterOpen = !rosterOpen"
      >
        People
      </button>
      <ThemeToggle />
      <button
        type="button"
        data-testid="leave-room"
        class="rounded-xl px-3 py-1.5 text-sm font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
        @click="leaveRoom"
      >
        Leave
      </button>
    </header>

    <div class="flex min-h-0 flex-1">
      <div class="flex min-w-0 flex-1 flex-col">
        <MessageList />
        <MessageComposer />
      </div>

      <RosterPanel class="hidden md:flex" />
      <div
        v-if="rosterOpen"
        class="fixed inset-0 z-20 bg-black/40 md:hidden"
        @click="rosterOpen = false"
      >
        <RosterPanel class="absolute top-0 right-0 h-full !flex" @click.stop />
      </div>
    </div>
  </div>
</template>
