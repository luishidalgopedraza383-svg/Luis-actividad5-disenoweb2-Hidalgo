import { randomBytes } from 'node:crypto'

export interface StoredUpload {
  id: string
  name: string
  mimeType: string
  size: number
  data: Buffer
  uploadedAt: number
}

/**
 * In-memory upload store with a total-size budget. Oldest uploads are
 * evicted first once the budget is exceeded — chat attachments are
 * ephemeral by design (matching the in-memory message history). See the
 * README for the persistent-storage upgrade path.
 */
export class UploadStore {
  private readonly uploads = new Map<string, StoredUpload>()
  private totalBytes = 0

  constructor(private readonly maxTotalBytes: number = 100 * 1024 * 1024) {}

  get size(): number {
    return this.uploads.size
  }

  get bytesUsed(): number {
    return this.totalBytes
  }

  put(input: { name: string; mimeType: string; data: Buffer }): StoredUpload {
    const upload: StoredUpload = {
      id: randomBytes(12).toString('base64url'),
      name: input.name,
      mimeType: input.mimeType,
      size: input.data.byteLength,
      data: input.data,
      uploadedAt: Date.now(),
    }
    this.uploads.set(upload.id, upload)
    this.totalBytes += upload.size

    // Maps iterate in insertion order, so the first keys are the oldest.
    for (const key of this.uploads.keys()) {
      if (this.totalBytes <= this.maxTotalBytes || key === upload.id) break
      const evicted = this.uploads.get(key)
      if (evicted) {
        this.uploads.delete(key)
        this.totalBytes -= evicted.size
      }
    }
    return upload
  }

  get(id: string): StoredUpload | undefined {
    return this.uploads.get(id)
  }
}
