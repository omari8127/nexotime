import { describe, expect, it } from 'vitest'
import {
  DISMISS_DAYS,
  detectPlatform,
  dismissInstall,
  installDismissed,
  installSteps,
  isInAppBrowser,
  isStandalone,
  shouldOfferInstall,
} from '@/lib/installApp'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

describe('qué equipo es', () => {
  it('reconoce iPhone, iPad (que se anuncia como Mac con pantalla táctil), Android y computadora', () => {
    expect(detectPlatform(IPHONE)).toBe('ios')
    expect(detectPlatform(IPAD_AS_MAC, 'MacIntel', 5)).toBe('ios')
    expect(detectPlatform(IPAD_AS_MAC, 'MacIntel', 0)).toBe('desktop') // una Mac de verdad
    expect(detectPlatform(ANDROID)).toBe('android')
    expect(detectPlatform(WINDOWS)).toBe('desktop')
  })

  it('el navegador dentro de otra app no puede instalar', () => {
    expect(isInAppBrowser(`${IPHONE} Instagram 320.0`)).toBe(true)
    expect(isInAppBrowser(`${ANDROID} [FBAN/FB4A;FBAV/440.0]`)).toBe(true)
    expect(isInAppBrowser(ANDROID)).toBe(false)
  })
})

describe('¿ya se abre como app?', () => {
  const media = (active: string) => (q: string) => ({ matches: q === `(display-mode: ${active})` })
  it('en pantalla completa o ventana propia, sí', () => {
    expect(isStandalone({ matchMedia: media('standalone') })).toBe(true)
    expect(isStandalone({ matchMedia: media('fullscreen') })).toBe(true)
    expect(isStandalone({ matchMedia: media('minimal-ui') })).toBe(true)
  })
  it('en iOS lo dice navigator.standalone', () => {
    expect(isStandalone({ navigatorStandalone: true, matchMedia: media('browser') })).toBe(true)
  })
  it('en una pestaña normal del navegador, no', () => {
    expect(isStandalone({ matchMedia: media('browser') })).toBe(false)
    expect(isStandalone({})).toBe(false)
  })
})

describe('pasos de instalación', () => {
  it('cada equipo tiene sus pasos y el iPad avisa de su sesión propia', () => {
    const text = (p: 'ios' | 'android' | 'desktop') => installSteps(p).steps.map((s) => s.text).join(' ')
    expect(text('ios')).toMatch(/Compartir.*tres puntos.*Agregar a pantalla de inicio/)
    expect(installSteps('ios').steps[0].icons).toEqual(['share', 'more'])
    expect(installSteps('ios').note).toMatch(/cuenta del reloj/)
    expect(text('android')).toMatch(/Instalar aplicación/)
    expect(text('desktop')).toMatch(/Instalar NEXOTIME/)
  })
})

describe('cuándo se ofrece', () => {
  const base = { signedIn: true, standalone: false, dismissed: false, platform: 'android' as const, nativePrompt: false, inAppBrowser: false }
  it('con cuenta, en el navegador, en un celular o tablet: sí', () => {
    expect(shouldOfferInstall(base)).toBe(true)
    expect(shouldOfferInstall({ ...base, platform: 'ios' })).toBe(true)
  })
  it('en una computadora solo si el navegador ofrece instalar', () => {
    expect(shouldOfferInstall({ ...base, platform: 'desktop' })).toBe(false)
    expect(shouldOfferInstall({ ...base, platform: 'desktop', nativePrompt: true })).toBe(true)
  })
  it('sin cuenta, ya instalada, descartada o dentro de otra app: no', () => {
    expect(shouldOfferInstall({ ...base, signedIn: false })).toBe(false)
    expect(shouldOfferInstall({ ...base, standalone: true })).toBe(false)
    expect(shouldOfferInstall({ ...base, dismissed: true })).toBe(false)
    expect(shouldOfferInstall({ ...base, inAppBrowser: true })).toBe(false)
  })
})

describe('"Ahora no"', () => {
  it('se calla 14 días y luego vuelve a ofrecerse', () => {
    const data = new Map<string, string>()
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
    const now = Date.parse('2026-12-11T12:00:00Z')
    expect(installDismissed(store, now)).toBe(false)
    dismissInstall(store, now)
    expect(installDismissed(store, now + (DISMISS_DAYS - 1) * 86_400_000)).toBe(true)
    expect(installDismissed(store, now + DISMISS_DAYS * 86_400_000)).toBe(false)
  })
})
