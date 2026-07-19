import { describe, expect, it } from 'vitest'
import request from 'supertest'
import { LIMITS } from '@vite-chat/shared'
import { createApp } from '../src/app.js'
import { UploadStore } from '../src/uploads.js'

function makeApp(store = new UploadStore()) {
  return { app: createApp({ uploads: store, webDistDir: null }), store }
}

describe('GET /healthz', () => {
  it('reports ok', async () => {
    const { app } = makeApp()
    const res = await request(app).get('/healthz')
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(true)
  })
})

describe('POST /api/uploads', () => {
  it('stores a file and returns its URL', async () => {
    const { app, store } = makeApp()
    const res = await request(app)
      .post('/api/uploads')
      .attach('file', Buffer.from('hello upload'), {
        filename: 'note.txt',
        contentType: 'text/plain',
      })

    expect(res.status).toBe(201)
    expect(res.body.url).toMatch(/^\/uploads\/[A-Za-z0-9_-]+$/)
    expect(res.body.name).toBe('note.txt')
    expect(res.body.size).toBe(12)
    expect(store.size).toBe(1)
  })

  it('rejects requests without a file', async () => {
    const { app } = makeApp()
    const res = await request(app).post('/api/uploads')
    expect(res.status).toBe(400)
  })

  it('rejects files over the shared size cap with 413', async () => {
    const { app, store } = makeApp()
    const oversized = Buffer.alloc(LIMITS.uploadBytes + 1, 1)
    const res = await request(app)
      .post('/api/uploads')
      .attach('file', oversized, { filename: 'huge.bin', contentType: 'application/octet-stream' })

    expect(res.status).toBe(413)
    expect(store.size).toBe(0)
  })

  it('never echoes path separators back in file names', async () => {
    const { app } = makeApp()
    // busboy strips directories, and sanitizeFileName neutralizes whatever
    // survives — either way no separator may come back out.
    const res = await request(app).post('/api/uploads').attach('file', Buffer.from('x'), {
      filename: '../a\\b.txt',
      contentType: 'text/plain',
    })
    expect(res.status).toBe(201)
    expect(res.body.name).not.toMatch(/[/\\]/)
    expect(res.body.name).toContain('b.txt')
  })
})

describe('GET /uploads/:id', () => {
  it('serves a stored upload with safe headers', async () => {
    const { app } = makeApp()
    const uploadRes = await request(app)
      .post('/api/uploads')
      .attach('file', Buffer.from('picture-bytes'), { filename: 'p.png', contentType: 'image/png' })

    const res = await request(app).get(uploadRes.body.url)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toContain('image/png')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.body.toString()).toBe('picture-bytes')
  })

  it('404s for unknown ids', async () => {
    const { app } = makeApp()
    const res = await request(app).get('/uploads/does-not-exist')
    expect(res.status).toBe(404)
  })
})

describe('UploadStore eviction', () => {
  it('evicts oldest uploads once the byte budget is exceeded', () => {
    const store = new UploadStore(10)
    const first = store.put({ name: 'a', mimeType: 'text/plain', data: Buffer.alloc(6) })
    const second = store.put({ name: 'b', mimeType: 'text/plain', data: Buffer.alloc(6) })
    expect(store.get(first.id)).toBeUndefined()
    expect(store.get(second.id)).toBeDefined()
    expect(store.bytesUsed).toBe(6)
  })

  it('never evicts the upload that was just stored', () => {
    const store = new UploadStore(4)
    const only = store.put({ name: 'big', mimeType: 'text/plain', data: Buffer.alloc(8) })
    expect(store.get(only.id)).toBeDefined()
    expect(store.size).toBe(1)
  })
})
