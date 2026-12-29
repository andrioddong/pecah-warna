import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const PRELOAD_RECOVERY_KEY = 'pecah-warna-preload-recovery-at'

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()

  const lastRecoveryAt = Number(window.sessionStorage.getItem(PRELOAD_RECOVERY_KEY) ?? 0)
  if (Date.now() - lastRecoveryAt < 30_000) {
    console.error('Modul aplikasi gagal dimuat kembali setelah refresh.', event)
    return
  }

  window.sessionStorage.setItem(PRELOAD_RECOVERY_KEY, String(Date.now()))
  window.location.reload()
})

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, {
        scope: import.meta.env.BASE_URL,
        updateViaCache: 'none',
      })
      .then((registration) => registration.update())
      .catch((error: unknown) => {
        console.error('Gagal memperbarui service worker PecahWarna.', error)
      })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
