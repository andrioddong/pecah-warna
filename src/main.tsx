import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch((error: unknown) => {
        console.error('Gagal mendaftarkan service worker PecahWarna.', error)
      })
  })
}

const splashStartedAt = performance.now()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Keep the HTML splash through the first React paint, then fade the overlay away.
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    const splash = document.getElementById('boot-splash')
    if (!splash) return

    const remaining = Math.max(0, 1050 - (performance.now() - splashStartedAt))
    window.setTimeout(() => {
      splash.classList.add('is-leaving')
      window.setTimeout(() => splash.remove(), 340)
    }, remaining)
  })
})
