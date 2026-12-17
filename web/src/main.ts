import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import { applyTheme, storedThemeId } from './lib/themes'
import './style.css'

applyTheme(storedThemeId())

createApp(App).use(createPinia()).use(router).mount('#app')
