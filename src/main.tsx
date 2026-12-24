import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

if (import.meta.env.PROD) {
  const appScope = new URL(import.meta.env.BASE_URL, window.location.origin).href

  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.getRegistrations()
      .then((registrations) => Promise.all(
        registrations
          .filter((registration) => registration.scope.startsWith(appScope))
          .map((registration) => registration.unregister()),
      ))
      .catch((error: unknown) => {
        console.error('Gagal melepas service worker PecahWarna.', error)
      })
  }

  if ('caches' in window) {
    void window.caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('pecah-warna-'))
          .map((key) => window.caches.delete(key)),
      ))
  }
}

const splashStartedAt = performance.now()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Keep the HTML splash visible through the first React paint, then fade it away.
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    const splash = document.getElementById('boot-splash')
    if (!splash) return

    const remaining = Math.max(0, 1050 - (performance.now() - splashStartedAt))
    window.setTimeout(() => {
      splash.classList.add('is-leaving')
      window.setTimeout(() => splash.remove(), 260)
    }, remaining)
  })
})
