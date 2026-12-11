import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { detectPlatform, isInAppBrowser, isStandalone } from '@/lib/installApp'

/** Chrome / Edge hand over this event when the site can be installed; it must be kept until the person taps. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

// Registered as soon as this module is imported (main.tsx), because the event can fire before any screen exists.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    installed = true
    notify()
  })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export type InstallResult = 'accepted' | 'dismissed' | 'manual'

export function useInstallApp() {
  const nativePrompt = useSyncExternalStore(subscribe, () => deferred !== null, () => false)
  const wasInstalled = useSyncExternalStore(subscribe, () => installed, () => false)

  const env = useMemo(() => {
    if (typeof navigator === 'undefined') return { platform: 'desktop' as const, standalone: false, inAppBrowser: false }
    return {
      platform: detectPlatform(navigator.userAgent, navigator.platform, navigator.maxTouchPoints ?? 0),
      standalone: isStandalone({
        matchMedia: window.matchMedia?.bind(window),
        navigatorStandalone: (navigator as Navigator & { standalone?: boolean }).standalone,
      }),
      inAppBrowser: isInAppBrowser(navigator.userAgent),
    }
  }, [])

  /** 'accepted' / 'dismissed': the browser's own install dialog ran. 'manual': there is none, show the steps. */
  const install = useCallback(async (): Promise<InstallResult> => {
    const event = deferred
    if (!event) return 'manual'
    deferred = null // the browser allows one use of the event
    notify()
    try {
      await event.prompt()
      return (await event.userChoice).outcome
    } catch {
      return 'manual'
    }
  }, [])

  return { ...env, standalone: env.standalone || wasInstalled, nativePrompt, install }
}
