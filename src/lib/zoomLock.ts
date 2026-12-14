/**
 * The program behaves like an app: no pinch or double-tap zoom, so a clock at the entrance never
 * stays enlarged and half off screen. The public website (welcome and legal pages) can still be
 * zoomed. iPhone and iPad ignore the viewport setting for pinching, hence the CSS class and the
 * gesture guards.
 */
import { LEGAL_PATHS } from '@/data/legal'

const PUBLIC_PATHS: string[] = ['/bienvenida', ...Object.values(LEGAL_PATHS)]

export const zoomAllowed = (pathname: string) => PUBLIC_PATHS.includes(pathname.replace(/(.)\/+$/, '$1'))

const VIEWPORT = 'width=device-width, initial-scale=1.0, viewport-fit=cover'

export function viewportFor(pathname: string): string {
  return zoomAllowed(pathname) ? VIEWPORT : `${VIEWPORT}, maximum-scale=1.0, user-scalable=no`
}

export function applyZoomLock(pathname: string): void {
  document.documentElement.classList.toggle('nx-app', !zoomAllowed(pathname))
  // The reloj also turns off what a long press does, and pull-to-refresh.
  document.documentElement.classList.toggle('nx-kiosk', pathname.startsWith('/clock'))
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', viewportFor(pathname))
}

export function installZoomGuards(): void {
  const locked = () => document.documentElement.classList.contains('nx-app')
  const block = (event: Event) => {
    if (locked()) event.preventDefault()
  }
  // Safari's own pinch events.
  document.addEventListener('gesturestart', block, { passive: false })
  document.addEventListener('gesturechange', block, { passive: false })
  document.addEventListener(
    'touchmove',
    (event: TouchEvent) => {
      if (event.touches.length > 1) block(event)
    },
    { passive: false },
  )
}
