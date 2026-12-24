import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// relative base: the build runs from any subfolder (GitHub Pages included)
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
