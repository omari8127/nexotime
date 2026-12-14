import { useEffect } from 'react'

/**
 * Keeps the screen on while the reloj is open (where the browser supports it). The system lets the
 * lock go when the app is put away, so it is asked for again on the way back and on the next tap.
 */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let asking = false
    let stopped = false

    const request = async () => {
      if (stopped || asking || (lock && !lock.released) || document.visibilityState !== 'visible') return
      asking = true
      try {
        const next = (await navigator.wakeLock?.request('screen')) ?? null
        if (stopped) void next?.release()
        else lock = next
      } catch {
        // Low battery or unsupported: the device's own auto-lock setting applies.
      } finally {
        asking = false
      }
    }

    void request()
    document.addEventListener('visibilitychange', request)
    document.addEventListener('pointerdown', request)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', request)
      document.removeEventListener('pointerdown', request)
      void lock?.release().catch(() => undefined)
    }
  }, [])
}
