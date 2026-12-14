import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from '@/App'
import { ErrorBoundary } from '@/components/shared/ErrorBoundary'
import { applyTheme, useUIStore } from '@/store/uiStore'
import { installErrorReporting } from '@/lib/errorReport'
import { watchForUpdates } from '@/lib/appUpdate'
import '@/hooks/useInstallApp' // starts listening for the browser's install offer right away
import { applyZoomLock, installZoomGuards } from '@/lib/zoomLock'
import '@/index.css'

applyTheme(useUIStore.getState().theme)
installErrorReporting()
applyZoomLock(window.location.pathname)
installZoomGuards()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
)

// Offline start: the service worker caches the app so the reloj checador opens with no Internet.
// Production only — in development it would serve stale files.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => watchForUpdates(registration))
      .catch(() => undefined)
    // Ask the browser not to evict the cached app and this device's stored identity when space is low.
    void navigator.storage?.persist?.()
  })
}
