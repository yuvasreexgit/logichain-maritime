import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const apiProxy = {
      '/api': {
        target: process.env.API_TARGET || 'http://localhost:8000',   // override: API_TARGET=http://localhost:8001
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
    }

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: apiProxy },
  // `npm run build` then `npm run preview`: the optimised site on port 4173, used for the public demo link
  // (a Cloudflare quick tunnel gives it an https://<random>.trycloudflare.com address).
  preview: { port: 4173, strictPort: true, proxy: apiProxy, allowedHosts: ['.trycloudflare.com'] },
  build: { chunkSizeWarningLimit: 1500 },
})
