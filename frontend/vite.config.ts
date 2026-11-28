import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Keep shared helpers out of the async chart chunk.
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (id.includes('/node_modules/recharts/')) return 'charts'
          if (/\/node_modules\/react(?:-dom)?\//.test(id)) return 'react'
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: false,
        ws: true,
      },
    },
  },
})
