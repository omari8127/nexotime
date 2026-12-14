import type { AttendanceSettings, FaceDistance, FaceStrictness } from '@/types'

export interface ResolvedKioskSettings {
  autoRegister: boolean
  autoRegisterSeconds: number
  faceStrictness: FaceStrictness
  /** Explicit distance limit, or null to use the strictness level. */
  faceThreshold: number | null
  /** Digital zoom of the face camera, 1 (none) to 2.5. */
  faceZoom: number
  faceDistance: FaceDistance
  minGapMinutes: number
  /** Number + PIN must be followed by a face that matches the employee's enrolled one (when they have one). */
  faceCheckOnPin: boolean
  /** Code that unlocks leaving the reloj checador back to the admin panel. */
  exitPin: string
}

export const KIOSK_DEFAULTS: ResolvedKioskSettings = {
  autoRegister: true,
  autoRegisterSeconds: 3,
  faceStrictness: 'balanced',
  faceThreshold: null,
  faceZoom: 1,
  faceDistance: 'auto',
  minGapMinutes: 2,
  faceCheckOnPin: true,
  // Sólo se usa mientras la empresa no fija el suyo propio en Configuración → Reloj checador.
  exitPin: '1234',
}

/**
 * The branch the kiosk is for: the first candidate that is a real branch of this company
 * (what was picked on the kiosk, the branch being worked on in the panel, the one this device
 * used last time), else the company's first branch.
 */
export function pickKioskBranch(branches: { id: string }[], ...candidates: (string | null | undefined)[]): string {
  return candidates.find((id) => id && branches.some((b) => b.id === id)) ?? branches[0]?.id ?? ''
}

/**
 * The device record of THIS branch. Never another branch's: its name is shown on the kiosk and its
 * id is stored on every punch, so borrowing one from a different branch would mislabel both.
 */
export function kioskDevice<T extends { branchId: string; status: string }>(devices: T[], branchId: string): T | undefined {
  const mine = devices.filter((d) => d.branchId === branchId)
  return mine.find((d) => d.status === 'online') ?? mine[0]
}

/**
 * Everyone who may clock in at this kiosk by number + PIN: the active staff of the whole company
 * (like face and QR/barcode already work at any branch), with this branch's own people first so a
 * number that exists in two branches resolves to the local one.
 */
export function punchableEmployees<T extends { branchId: string; status: string }>(employees: T[], branchId: string): T[] {
  const active = employees.filter((e) => e.status === 'active')
  return [...active.filter((e) => e.branchId === branchId), ...active.filter((e) => e.branchId !== branchId)]
}

export function resolveKiosk(settings: AttendanceSettings | undefined): ResolvedKioskSettings {
  const k = settings?.kiosk ?? {}
  return {
    autoRegister: k.autoRegister ?? KIOSK_DEFAULTS.autoRegister,
    autoRegisterSeconds: Math.min(10, Math.max(1, k.autoRegisterSeconds ?? KIOSK_DEFAULTS.autoRegisterSeconds)),
    faceStrictness: k.faceStrictness ?? KIOSK_DEFAULTS.faceStrictness,
    // Read from faceMatchLimit (current engine). A faceThreshold saved for the previous engine is ignored.
    faceThreshold: typeof k.faceMatchLimit === 'number' ? Math.min(0.5, Math.max(0.3, k.faceMatchLimit)) : null,
    faceZoom: typeof k.faceZoom === 'number' ? Math.min(2.5, Math.max(1, k.faceZoom)) : KIOSK_DEFAULTS.faceZoom,
    faceDistance:
      k.faceDistance === 'near' || k.faceDistance === 'normal' || k.faceDistance === 'far' || k.faceDistance === 'auto'
        ? k.faceDistance
        : KIOSK_DEFAULTS.faceDistance,
    minGapMinutes: Math.min(30, Math.max(0, k.minGapMinutes ?? KIOSK_DEFAULTS.minGapMinutes)),
    faceCheckOnPin: k.faceCheckOnPin ?? KIOSK_DEFAULTS.faceCheckOnPin,
    exitPin: /^\d{4,8}$/.test(k.exitPin ?? '') ? (k.exitPin as string) : KIOSK_DEFAULTS.exitPin,
  }
}

/**
 * How long a kiosk screen may sit untouched before going back to the start (null: it leaves by itself).
 * The camera screens get longer, because standing still in front of them is using them.
 */
export function idleReturnMs(screen: string, autoRegister: boolean): number | null {
  if (screen === 'idle' || screen === 'success' || screen === 'blocked') return null
  if (screen === 'confirm' && autoRegister) return null
  return screen === 'face' || screen === 'verify' ? 45_000 : 30_000
}
