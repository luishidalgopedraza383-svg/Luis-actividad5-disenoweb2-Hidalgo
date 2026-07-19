import { createRouter, createWebHistory } from 'vue-router'
import JoinPage from './pages/JoinPage.vue'
import ChatPage from './pages/ChatPage.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'join', component: JoinPage },
    { path: '/r/:roomId', name: 'room', component: ChatPage, props: true },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
