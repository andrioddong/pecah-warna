import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const cdnPackages = [
  '@supabase/supabase-js',
  'jspdf',
  'lucide-react',
  'paper',
  'react',
  'react-dom',
  'svg2pdf.js',
]

const isCdnPackage = (id: string) =>
  cdnPackages.some((packageName) => id === packageName || id.startsWith(`${packageName}/`))

// https://vite.dev/config/
export default defineConfig({
  base: '/pecah-warna/',
  plugins: [react()],
  build: {
    // Runtime packages are resolved by the import map in index.html at runtime.
    rollupOptions: {
      external: isCdnPackage,
    },
  },
})
