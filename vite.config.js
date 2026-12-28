import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import localize from './scripts/i18n.mjs'

export default defineConfig(({ mode }) => ({
  build:
    mode === 'standalone'
      ? {}
      : {
          rollupOptions: { input: { index: 'index.html', 'feed-start': 'src/feed-start.js' } },
        },
  plugins: [react({ babel: { plugins: [localize] } })],
  worker: { format: 'es' },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
}))
