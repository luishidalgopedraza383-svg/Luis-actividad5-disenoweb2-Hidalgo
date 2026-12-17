import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// The dev server proxies API + websocket traffic to the Node server so the
// browser talks to a single origin in development, exactly like production.
const serverPort = Number(process.env.SERVER_PORT ?? 8080)
const target = `http://localhost:${serverPort}`

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  server: {
    port: Number(process.env.WEB_PORT ?? 8080),
    // Listen on 0.0.0.0 so other devices on the LAN can reach the dev server.
    host: true,
    strictPort: true,
    proxy: {
      '/socket.io': { target, ws: true },
      '/api': { target },
      '/uploads': { target },
    },
  },
  preview: {
    port: Number(process.env.WEB_PREVIEW_PORT ?? 4173),
    strictPort: true,
  },
})
