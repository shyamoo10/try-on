export class ImageCache {
  private cache = new Map<string, Promise<ImageBitmap>>()

  async load(url: string): Promise<ImageBitmap> {
    let p = this.cache.get(url)
    if (!p) {
      p = fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error(`Image load failed: ${url} (${r.status})`)
          return r.blob()
        })
        .then((blob) => createImageBitmap(blob, { resizeWidth: 1024, resizeQuality: 'high' }))
        .catch((err) => {
          this.cache.delete(url)
          throw err
        })
      this.cache.set(url, p)
    }
    return p
  }

  /** Kick off a load without awaiting (prewarms the cache). */
  preload(url: string): void {
    void this.load(url)
  }

  has(url: string): boolean {
    return this.cache.has(url)
  }

  clear(): void {
    this.cache.clear()
  }
}

export const imageCache = new ImageCache()
