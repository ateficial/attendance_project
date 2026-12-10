import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    host: '127.0.0.1',
    port: 3000,
    proxy: {
      '/api': {
        target: process.env.ATTENDANCE_DEV_POCKETBASE || 'http://127.0.0.1:8090',
        changeOrigin: false,
      }
    }
  },
  preview: {
    host: '127.0.0.1',
    port: 3000,
  }
})
