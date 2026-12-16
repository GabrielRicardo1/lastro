import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base relativa: o build roda em qualquer subpasta (GitHub Pages incluso)
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://localhost:8000' },
  },
  build: {
    chunkSizeWarningLimit: 900,
  },
})
