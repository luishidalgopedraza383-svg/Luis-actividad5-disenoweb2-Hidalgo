<script setup lang="ts">
import { useId } from 'vue'

/**
 * Identity of the local assistant. Hand-drawn instead of DiceBear so bot
 * messages are recognisable at a glance: a muted violet badge with a
 * sparkle (no glow, no neon — it has to sit next to the regular avatars).
 */
const gradientId = `ai-avatar-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`
</script>

<template>
  <svg viewBox="0 0 40 40" role="img" aria-label="Asistente IA" class="block shrink-0">
    <defs>
      <linearGradient :id="gradientId" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#7d77c6" />
        <stop offset="55%" stop-color="#8f7bce" />
        <stop offset="100%" stop-color="#a387cf" />
      </linearGradient>
    </defs>
    <circle cx="20" cy="20" r="20" :fill="`url(#${gradientId})`" />
    <circle
      cx="20"
      cy="20"
      r="19"
      fill="none"
      stroke="rgba(255, 255, 255, 0.32)"
      stroke-width="1.25"
    />
    <!-- Four-point sparkle, the "assistant" glyph -->
    <path
      d="M20 9.5c1.3 5.7 4.8 9.2 10.5 10.5-5.7 1.3-9.2 4.8-10.5 10.5-1.3-5.7-4.8-9.2-10.5-10.5C15.2 18.7 18.7 15.2 20 9.5Z"
      fill="rgba(255, 255, 255, 0.95)"
    />
    <path
      d="M31.5 5.4c.4 1.7 1.4 2.7 3.1 3.1-1.7.4-2.7 1.4-3.1 3.1-.4-1.7-1.4-2.7-3.1-3.1 1.7-.4 2.7-1.4 3.1-3.1Z"
      fill="rgba(255, 255, 255, 0.72)"
    />
  </svg>
</template>
