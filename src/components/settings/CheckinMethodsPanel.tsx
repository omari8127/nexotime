import { useEffect, useState } from 'react'
import { Barcode, Camera, QrCode, ScanFace, UserRound, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { toast } from '@/components/ui/toast'
import { usePermissions } from '@/hooks/useScopedData'
import { resolveCheckin, type CheckinMethod, type ResolvedCheckin } from '@/lib/checkin'
import { useFeature } from '@/lib/license/features'
import { photoSwitchReady } from '@/services/live/liveApi'
import { useDataStore } from '@/store/dataStore'

const METHODS: Array<{ key: CheckinMethod; title: string; text: string; Icon: LucideIcon }> = [
  { key: 'face', title: 'Reconocimiento facial', text: 'El empleado mira a la cámara.', Icon: ScanFace },
  { key: 'number', title: 'Número de empleado y PIN', text: 'Escribe su número y su PIN. No necesita cámara si la foto está apagada.', Icon: UserRound },
  { key: 'qr', title: 'Código QR', text: 'Muestra su credencial a la cámara.', Icon: QrCode },
  { key: 'barcode', title: 'Código de barras', text: 'Acerca su credencial a la cámara o al lector.', Icon: Barcode },
]

/** Configuración → Métodos de registro: what the reloj offers, and whether it takes photos. */
export function CheckinMethodsPanel() {
  const company = useDataStore((s) => s.company)
  const mode = useDataStore((s) => s.mode)
  const updateSettings = useDataStore((s) => s.updateSettings)
  const currentUser = useDataStore((s) => s.currentUser)
  const canManage = usePermissions().can('settings.manage')
  const faceAllowed = useFeature('face')
  const saved = resolveCheckin(company.attendanceSettings, faceAllowed)
  const [draft, setDraft] = useState<ResolvedCheckin>(saved)

  // Turning the photo off needs the database step 034; without it the server would refuse the checadas.
  const [ready, setReady] = useState(mode !== 'live')
  useEffect(() => {
    if (mode !== 'live') return
    let alive = true
    void photoSwitchReady().then((ok) => alive && setReady(ok))
    return () => {
      alive = false
    }
  }, [mode])

  const offered = METHODS.filter((m) => m.key !== 'face' || faceAllowed)
  const onCount = offered.filter((m) => draft[m.key]).length
  const dirty = (Object.keys(draft) as (keyof ResolvedCheckin)[]).some((k) => draft[k] !== saved[k])
  const set = (key: keyof ResolvedCheckin, value: boolean) => setDraft((d) => ({ ...d, [key]: value }))

  const save = () => {
    updateSettings(
      {
        checkin: {
          ...(company.attendanceSettings.checkin ?? {}),
          photo: draft.photo,
          qr: draft.qr,
          barcode: draft.barcode,
          number: draft.number,
          // Without the face module the switch is not shown: leave what the company had.
          ...(faceAllowed ? { face: draft.face } : {}),
        },
      },
      currentUser,
    )
    toast.success('Métodos de registro actualizados', 'En la tablet, toca recargar para verlos.')
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Camera className="h-4 w-4 text-primary" />
            Fotos
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Label>Tomar foto al checar</Label>
              <p className="mt-1 text-sm text-muted-foreground">
                Encendida, el reloj guarda una foto de quien checa. Apagada, no toma ni guarda fotos.
              </p>
            </div>
            <Switch checked={draft.photo} onCheckedChange={(v) => set('photo', v)} disabled={!canManage || (!ready && draft.photo)} />
          </div>
          {!draft.photo ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Sin foto, quien sepa el PIN o tenga la credencial de otra persona puede checar por ella, y no habrá
              forma de comprobarlo. Tampoco se compara el rostro después del PIN.
            </p>
          ) : null}
          {!ready ? (
            <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
              Para poder apagarla falta un paso en la base de datos (actualización 034). Pídeselo a tu proveedor.
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Aplica al reloj checador. Desde el celular del empleado la foto se pide siempre.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Métodos en el reloj</CardTitle>
          <p className="text-sm text-muted-foreground">Apaga los que tu empresa no use. Debe quedar al menos uno.</p>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          {offered.map((m) => (
            <div key={m.key} className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
              <div className="flex items-start gap-3">
                <m.Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div>
                  <Label>{m.title}</Label>
                  <p className="mt-1 text-sm text-muted-foreground">{m.text}</p>
                </div>
              </div>
              <Switch
                checked={draft[m.key]}
                onCheckedChange={(v) => set(m.key, v)}
                disabled={!canManage || (draft[m.key] && onCount === 1)}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {canManage ? (
        <Button onClick={save} disabled={!dirty}>
          Guardar cambios
        </Button>
      ) : null}
    </div>
  )
}
