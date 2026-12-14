/**
 * "Métodos de registro" (Configuración): which ways of checking in the company's reloj offers, and whether it
 * takes photos. Everything is on unless the company turned it off.
 */
import { needsEntryPhoto } from '@/lib/photoEvidence'
import type { AttendanceSettings, CaptureMethod, CheckinSettings, PunchType } from '@/types'

export type CheckinMethod = 'face' | 'qr' | 'barcode' | 'number'
export type ResolvedCheckin = Required<CheckinSettings>

export function resolveCheckin(settings: AttendanceSettings | undefined, faceAllowed = true): ResolvedCheckin {
  const c = settings?.checkin ?? {}
  const resolved = {
    photo: c.photo !== false,
    face: faceAllowed && c.face !== false,
    qr: c.qr !== false,
    barcode: c.barcode !== false,
    number: c.number !== false,
  }
  // A clock with no way in would lock everyone out: number and PIN stays.
  if (!resolved.face && !resolved.qr && !resolved.barcode && !resolved.number) resolved.number = true
  return resolved
}

/** True when this movement can only be saved with a photo (the company may have turned photos off). */
export const requiresEntryPhoto = (settings: AttendanceSettings | undefined, method: CaptureMethod, type: PunchType) =>
  resolveCheckin(settings).photo && needsEntryPhoto(method, type)
