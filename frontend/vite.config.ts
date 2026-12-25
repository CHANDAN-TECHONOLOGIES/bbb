import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // expose on LAN so phones can scan QR codes
    allowedHosts: true, // allow cloudflared quick-tunnel domains
    proxy: {
      // Phone only needs port 5173 — API + uploads are proxied to FastAPI.
      '/api': 'http://localhost:8000',
      '/uploads': 'http://localhost:8000',
    },
  },
})
