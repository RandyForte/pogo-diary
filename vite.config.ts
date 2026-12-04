import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // GitHub Pages serves the site from /<repo>/ (build and preview run in production mode); dev stays at /
  base: mode === 'production' ? '/pogo-diary/' : '/',
  server: {
    port: 3000,
  },
}))
