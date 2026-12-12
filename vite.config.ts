import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/jf': {
        target: process.env.VITE_JELLYFIN_URL || 'http://192.168.1.5:8096',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/jf/, ''),
      },
    },
  },
})
