import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const output = new URL('../dist/', import.meta.url)
const outputPath = fileURLToPath(output)
const files = (await readdir(output, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
  .map((entry) => relative(outputPath, join(entry.parentPath, entry.name)))
  .sort()

const revision = createHash('sha256')
for (const file of files) {
  revision.update(file)
  revision.update(await readFile(join(outputPath, file)))
}
const manifest = files.map((file) => '/' + file.split(sep).map(encodeURIComponent).join('/'))
const source = `
const cacheName = ${JSON.stringify('raasta-shell-' + revision.digest('hex').slice(0, 16))}
const files = ${JSON.stringify(manifest)}
const appAssets = new Set(files)

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) =>
    cache.addAll(files.map((url) => new Request(url, { cache: 'reload' })))
  ))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith('raasta-shell-') && key !== cacheName)
    .map((key) => caches.delete(key))
  )).then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(async () => {
      const cache = await caches.open(cacheName)
      return (await cache.match('/index.html')) ?? Response.error()
    }))
  } else if (appAssets.has(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      (await cache.match(url.pathname)) ?? fetch(event.request)
    ))
  }
})
`
await writeFile(new URL('sw.js', output), source)
