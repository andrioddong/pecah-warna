import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// All runtime packages (react, react-dom, lucide-react, @supabase/supabase-js,
// jspdf, paper, svg2pdf.js) are bundled into the build output. They were
// previously loaded at runtime from esm.sh via an import map, which made the
// first paint wait on a chain of CDN round trips and left the catalog empty
// for several seconds.
export default defineConfig({
  base: '/pecah-warna/',
  plugins: [react()],
})
