<script setup lang="ts">
import ToastStack from './components/ToastStack.vue'
</script>

<template>
  <div class="flex h-full flex-col">
    <RouterView />
    <ToastStack />
  </div>
</template>
