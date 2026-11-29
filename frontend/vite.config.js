import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        // When the backend isn't running, answer 503 so the UI shows the "Backend offline" banner.
        configure: (proxy) => {
          proxy.on('error', (_err, _req, res) => {
            if (res && !res.headersSent && typeof res.writeHead === 'function') {
              res.writeHead(503, { 'Content-Type': 'application/json' })
            }
            if (res && typeof res.end === 'function') res.end(JSON.stringify({ detail: 'backend_offline' }))
          })
        },
      },
    },
  },
  build: { chunkSizeWarningLimit: 1500 },
})
