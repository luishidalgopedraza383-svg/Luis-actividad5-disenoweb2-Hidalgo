import { existsSync } from 'node:fs'
import path from 'node:path'
import express, { type NextFunction, type Request, type Response } from 'express'
import multer, { MulterError } from 'multer'
import { LIMITS } from '@vite-chat/shared'
import { sanitizeFileName } from './sanitize.js'
import type { UploadStore } from './uploads.js'

export interface AppOptions {
  uploads: UploadStore
  /** Absolute path to the built SPA. Pass null to run API-only (tests). */
  webDistDir?: string | null
}

/**
 * The Express app serves three things from one origin:
 *  1. the REST endpoints (health + capped file uploads)
 *  2. previously uploaded files
 *  3. the built Vue SPA with a history-API fallback
 * Socket.IO attaches to the same HTTP server in index.ts, which is the whole
 * point of this architecture: one deployable, no cross-origin websocket.
 */
export function createApp({ uploads, webDistDir = null }: AppOptions): express.Express {
  const app = express()
  app.disable('x-powered-by')

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true, uptime: process.uptime() })
  })

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: LIMITS.uploadBytes, files: 1 },
  })

  app.post('/api/uploads', upload.single('file'), (req, res) => {
    const file = req.file
    if (!file || file.size === 0) {
      res.status(400).json({ error: 'Se esperaba un campo "file" no vacío' })
      return
    }
    const stored = uploads.put({
      name: sanitizeFileName(file.originalname),
      mimeType: file.mimetype || 'application/octet-stream',
      data: file.buffer,
    })
    res.status(201).json({
      url: `/uploads/${stored.id}`,
      name: stored.name,
      size: stored.size,
      mimeType: stored.mimeType,
    })
  })

  app.get('/uploads/:id', (req, res) => {
    const stored = uploads.get(req.params.id)
    if (!stored) {
      res.status(404).json({ error: 'Subida no encontrada o caducada' })
      return
    }
    res.setHeader('Content-Type', stored.mimeType)
    res.setHeader('Content-Length', String(stored.size))
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(stored.name)}`,
    )
    // Uploads are user content: never let the browser sniff them into HTML.
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'")
    res.end(stored.data)
  })

  if (webDistDir && existsSync(webDistDir)) {
    const indexHtml = path.join(webDistDir, 'index.html')
    app.use(express.static(webDistDir, { index: 'index.html', maxAge: '1h' }))
    // History-API fallback: any other GET that accepts HTML gets the SPA.
    app.use((req, res, next) => {
      if (req.method === 'GET' && req.accepts('html')) {
        res.sendFile(indexHtml)
        return
      }
      next()
    })
  }

  // Multer size violations surface as a 413 instead of a generic 500.
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof MulterError && err.code === 'LIMIT_FILE_SIZE') {
      res
        .status(413)
        .json({
          error: `El archivo supera el límite de ${Math.round(LIMITS.uploadBytes / 1024 / 1024)} MB`,
        })
      return
    }
    next(err)
  })

  return app
}
