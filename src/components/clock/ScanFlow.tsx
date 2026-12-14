import { useEffect, useRef, useState } from 'react'
import { Keyboard } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CameraScanner, type CameraScannerHandle } from '@/components/clock/CameraScanner'
import { KioskAlert } from '@/components/clock/KioskAlert'
import type { PhotoCapture } from '@/lib/photoEvidence'

/**
 * Reads a QR or barcode credential from the camera, a USB scanner
 * (they behave like a keyboard and end with Enter) or manual typing. The parent
 * resolves the code to an employee and returns an error message when it can't.
 * The camera feed is live the whole time this screen is shown (it is how the
 * code gets read), so a code accepted from any source also grabs a fleeting
 * verification photo from that same feed — so a badge can't be used for
 * someone else without it showing who actually checked in.
 */
export function ScanFlow({
  mode,
  onCode,
  onCancel,
  demoCode,
  takesPhoto = true,
}: {
  mode: 'qr' | 'barcode'
  /** `photo` is the frame grabbed when the code was read: it is saved with the movement.
   *  Returns an error message to show, or null when the code was accepted. */
  onCode: (code: string, photo?: PhotoCapture) => string | null
  onCancel: () => void
  /** Demo mode only: a valid code to use when there is no badge at hand. */
  demoCode?: string
  /** False when the company turned photos off (Configuración → Métodos de registro). */
  takesPhoto?: boolean
}) {
  const [manual, setManual] = useState('')
  const isQr = mode === 'qr'
  const [error, setError] = useState<string | null>(null)
  const [errorTick, setErrorTick] = useState(0)
  const lastRead = useRef<{ code: string; at: number }>({ code: '', at: 0 })
  const scannerRef = useRef<CameraScannerHandle>(null)

  const submit = (raw: string) => {
    const code = raw.trim()
    if (!code) return
    // A badge held in front of the camera is decoded many times per second.
    const now = Date.now()
    if (lastRead.current.code === code && now - lastRead.current.at < 3000) return
    lastRead.current = { code, at: now }
    setError(onCode(code, scannerRef.current?.capture()))
    setErrorTick((t) => t + 1)
  }

  useEffect(() => {
    if (!error) return
    const id = setTimeout(() => setError(null), 4000)
    return () => clearTimeout(id)
  }, [error])

  return (
    <div className="flex flex-col items-center gap-5 text-center tight:gap-3 land:flex-row land:gap-4">
      <CameraScanner ref={scannerRef} kind={mode} onDecode={submit} />

      {/* Below the camera; beside it on a phone held sideways. */}
      <div className="flex w-full min-w-0 flex-col items-center gap-5 tight:gap-2 land:flex-1">
      <div className="space-y-1 tight:space-y-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 tight:hidden">
          {isQr ? 'Lector de código QR' : 'Lector de código de barras'}
        </p>
        <p className="text-lg font-semibold text-slate-900 tight:text-base tight:leading-snug">
          {isQr ? 'Coloca tu código frente a la cámara' : 'Acerca tu credencial a la cámara o al lector'}
        </p>
        <p className="text-sm text-slate-500 tight:text-[13px]">
          {isQr
            ? 'Se registra automáticamente al leerlo.'
            : 'También funciona con un lector USB: escanea con este campo activo.'}
        </p>
        {takesPhoto ? <p className="text-xs text-slate-400">Al entrar se toma además una foto de tu cara.</p> : null}
      </div>

      {error ? <KioskAlert message={error} shakeKey={errorTick} /> : null}

      <form
        className="flex w-full items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          submit(manual)
          setManual('')
        }}
      >
        <div className="relative flex-1">
          <Keyboard className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            autoFocus={!isQr}
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="Lector USB o escribe el código"
            autoComplete="off"
            spellCheck={false}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          />
        </div>
        <Button type="submit" variant="secondary" disabled={!manual.trim()}>
          Validar
        </Button>
      </form>

      <div className="flex w-full items-center justify-between">
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        {demoCode ? (
          <button
            type="button"
            onClick={() => submit(demoCode)}
            className="text-[13px] text-slate-500 underline-offset-4 hover:text-slate-800 hover:underline"
          >
            Usar credencial de ejemplo
          </button>
        ) : null}
      </div>
      </div>
    </div>
  )
}
