/**
 * "Instalar NEXOTIME como app": the program is a website, but the browser can give it its own icon and open it
 * full screen, with no address bar. Chrome / Edge on Android and computers offer a one-tap install; iPhone and
 * iPad (Safari) only through "Compartir → Agregar a pantalla de inicio", so there the person is shown the steps.
 */

export type InstallPlatform = 'ios' | 'android' | 'desktop'

export function detectPlatform(ua: string, platform = '', touchPoints = 0): InstallPlatform {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios'
  // iPadOS 13 and later announces itself as a Mac, with a touch screen.
  if (/Macintosh|MacIntel/i.test(`${ua} ${platform}`) && touchPoints > 1) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'desktop'
}

/** Browsers inside another app (Facebook, Instagram, WhatsApp…): they cannot install anything. */
export function isInAppBrowser(ua: string): boolean {
  return /FBAN|FBAV|Instagram|Line\/|MicroMessenger|WhatsApp|Snapchat|TikTok/i.test(ua)
}

/** Already opened from its icon (full screen / standalone window): nothing to install. */
export function isStandalone(env: {
  matchMedia?: (query: string) => { matches: boolean }
  navigatorStandalone?: boolean
}): boolean {
  if (env.navigatorStandalone === true) return true // iOS home-screen apps
  const media = env.matchMedia
  if (!media) return false
  return ['standalone', 'fullscreen', 'minimal-ui'].some((mode) => media(`(display-mode: ${mode})`).matches)
}

/** The browser button a step talks about, drawn next to it. */
export type StepIcon = 'share' | 'more' | 'addToHome' | 'menu' | 'install' | 'done'

export interface InstallStep {
  text: string
  icons?: StepIcon[]
}

export interface InstallSteps {
  title: string
  steps: InstallStep[]
  note?: string
}

export function installSteps(platform: InstallPlatform, audience: 'staff' | 'employee' = 'staff'): InstallSteps {
  if (platform === 'ios') {
    return {
      title: 'Poner el ícono en iPhone o iPad',
      steps: [
        { text: 'En Safari toca Compartir. Si no lo ves, toca primero el botón de tres puntos.', icons: ['share', 'more'] },
        { text: 'Desliza la lista y elige «Agregar a pantalla de inicio» (o «Agregar a inicio»).', icons: ['addToHome'] },
        { text: 'Toca «Agregar», arriba a la derecha. Listo: abre NEXOTIME desde tu nuevo ícono.', icons: ['done'] },
      ],
      note:
        audience === 'employee'
          ? 'Abre tu ícono y escribe tu PIN una vez: después entras directo.'
          : 'La app del ícono guarda su propia sesión. En un iPad que será el reloj checador, ábrela desde el ícono e inicia sesión con la cuenta del reloj.',
    }
  }
  if (platform === 'android') {
    return {
      title: 'Instalar en Android',
      steps: [
        { text: 'En Chrome, toca el menú de tres puntos (arriba a la derecha).', icons: ['menu'] },
        { text: 'Elige «Instalar aplicación» (o «Agregar a la pantalla principal»).', icons: ['addToHome'] },
        { text: 'Confirma. Abre NEXOTIME desde su nuevo ícono: se ve en pantalla completa, sin la barra del navegador.', icons: ['done'] },
      ],
    }
  }
  return {
    title: 'Instalar en esta computadora',
    steps: [
      {
        text: 'En Chrome o Edge, haz clic en el ícono de instalar al final de la barra de direcciones, o en el menú → «Instalar NEXOTIME».',
        icons: ['install'],
      },
      { text: 'Confirma. NEXOTIME se abre en su propia ventana, con su ícono en el escritorio o en la barra de tareas.', icons: ['done'] },
    ],
  }
}

/* ------------------------------ "Ahora no" ------------------------------ */

export const DISMISS_KEY = 'nexotime.installDismissed'
export const DISMISS_DAYS = 14
const DAY_MS = 86_400_000

interface KV {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function installDismissed(store: KV, now: number = Date.now()): boolean {
  try {
    return Number(store.getItem(DISMISS_KEY)) > now
  } catch {
    return false
  }
}

export function dismissInstall(store: KV, now: number = Date.now(), days: number = DISMISS_DAYS): void {
  try {
    store.setItem(DISMISS_KEY, String(now + days * DAY_MS))
  } catch {
    /* private mode: it will just show again next time */
  }
}

/** Should the invitation be shown at all? */
export function shouldOfferInstall(input: {
  signedIn: boolean
  standalone: boolean
  dismissed: boolean
  platform: InstallPlatform
  nativePrompt: boolean
  inAppBrowser: boolean
}): boolean {
  if (!input.signedIn || input.standalone || input.dismissed || input.inAppBrowser) return false
  // A computer without the browser's own install button (Firefox, Safari on Mac) has nothing to show.
  return input.nativePrompt || input.platform !== 'desktop'
}
