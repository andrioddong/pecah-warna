import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: '/pecah-warna/',
  build: {
    manifest: 'pwa-assets.json',
  },
  plugins: [react()],
})
