import { createServer } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { RoomManager } from './rooms.js'
import { attachSocket } from './socket.js'
import { UploadStore } from './uploads.js'

const here = path.dirname(fileURLToPath(import.meta.url))

const port = Number(process.env.PORT ?? 8080)
const host = process.env.HOST ?? '0.0.0.0'
// Built SPA location: overridable for Docker, defaults to the workspace layout.
const webDistDir = process.env.WEB_DIST
  ? path.resolve(process.env.WEB_DIST)
  : path.resolve(here, '../../web/dist')

const uploads = new UploadStore()
const rooms = new RoomManager()

const app = createApp({ uploads, webDistDir })
const httpServer = createServer(app)
const io = attachSocket(httpServer, { rooms, uploads })

httpServer.listen(port, host, () => {
  console.log(`vite-chat listening on http://${host}:${port} (SPA: ${webDistDir})`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    io.close()
    httpServer.close(() => process.exit(0))
    // Open websockets keep the server alive; don't wait forever.
    setTimeout(() => process.exit(0), 3000).unref()
  })
}
