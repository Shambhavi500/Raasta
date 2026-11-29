import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import vercel from './vercel.json' with { type: 'json' }

const securityHeaders = Object.fromEntries(vercel.headers[0].headers.map(({ key, value }) => [key, value]))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@raasta-assets': fileURLToPath(new URL('../app/app/src/main/assets', import.meta.url)),
    },
  },
  server: {
    fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] },
  },
  preview: { headers: securityHeaders },
  assetsInclude: ['**/*.bin'],
  test: { include: ['src/**/*.test.ts'] },
})
