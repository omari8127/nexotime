import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { CameraOff, LoaderCircle } from 'lucide-react'
import { videoFrameCanvas } from '@/lib/camera'
import { prepareCodeReader, readCode, type ScanKind } from '@/lib/codeReader'
import { encodePhotoCapture, KIOSK_PHOTO_MAX_SIDE, type PhotoCapture } from '@/lib/photoEvidence'

/** Pixels of the longest side that are analysed: enough for a badge at arm's length, light for a tablet. */
const READ_SIDE = 960

function describeCameraError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : ''
  if (!navigator.mediaDevices?.getUserMedia) {
    return 'El navegador no permite usar la cámara en esta conexión. Abre el reloj desde una dirección segura (https).'
  }
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'La cámara está bloqueada. Permite el acceso en el navegador y vuelve a intentarlo.'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No se encontró una cámara en este equipo. Usa un lector USB o escribe el código.'
  }
  if (name === 'NotReadableError') {
    return 'La cámara está siendo usada por otra aplicación.'
  }
  return 'No se pudo iniciar la cámara.'
}

export interface CameraScannerHandle {
  /** A still frame of the live feed, kept as the evidence photo of the movement (see ClockPage). */
  capture: () => PhotoCapture | undefined
}

/**
 * Live camera decoding. Calls `onDecode` for every frame that contains a code — the parent
 * debounces. The camera is always released on unmount.
 */
export const CameraScanner = forwardRef<CameraScannerHandle, { kind: ScanKind; onDecode: (text: string) => void }>(
  function CameraScanner({ kind, onDecode }, ref) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<'starting' | 'ready' | 'error'>('starting')
  const [message, setMessage] = useState('')
  const decodeRef = useRef(onDecode)
  useEffect(() => {
    decodeRef.current = onDecode
  })
  useImperativeHandle(ref, () => ({
    capture: () => {
      try {
        return videoRef.current ? encodePhotoCapture(videoFrameCanvas(videoRef.current, KIOSK_PHOTO_MAX_SIDE), KIOSK_PHOTO_MAX_SIDE) : undefined
      } catch {
        return undefined // the movement is registered without a photo rather than not at all
      }
    },
  }))

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | undefined
    let timer: number | undefined
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })

    const tick = async () => {
      const video = videoRef.current
      if (stopped || !video || !context) return
      try {
        if (video.readyState >= 2 && video.videoWidth) {
          const scale = Math.min(1, READ_SIDE / Math.max(video.videoWidth, video.videoHeight))
          canvas.width = Math.round(video.videoWidth * scale)
          canvas.height = Math.round(video.videoHeight * scale)
          context.drawImage(video, 0, 0, canvas.width, canvas.height)
          const text = await readCode(context.getImageData(0, 0, canvas.width, canvas.height), kind)
          if (text && !stopped) decodeRef.current(text)
        }
      } catch {
        /* a frame that could not be read: try the next one */
      }
      if (!stopped) timer = window.setTimeout(tick, 80)
    }

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        })
      } catch (err) {
        if (stopped) return
        setMessage(describeCameraError(err))
        setState('error')
        return
      }
      const video = videoRef.current
      if (stopped || !video) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      // Cameras that can focus by themselves should keep doing it while the badge moves closer.
      await stream
        .getVideoTracks()[0]
        ?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
        .catch(() => undefined)
      video.srcObject = stream
      await video.play().catch(() => undefined)
      try {
        await prepareCodeReader()
      } catch {
        if (stopped) return
        setMessage('No se pudo preparar el lector. Usa un lector USB o escribe el código.')
        setState('error')
        return
      }
      if (stopped) return
      setState('ready')
      void tick()
    }
    void start()

    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [kind])

  return (
    <div className="relative aspect-square w-[min(22rem,100%,52dvh)] shrink-0 tight:w-[min(22rem,100%,40dvh)] land:w-[min(18rem,45%,60dvh)] overflow-hidden rounded-2xl border border-slate-300 bg-slate-900">
      {/* Mirrored like the face screen: move the badge right and it goes right. Reading uses the true image. */}
      <video
        ref={videoRef}
        muted
        playsInline
        className={`h-full w-full -scale-x-100 object-cover ${state === 'ready' ? '' : 'invisible'}`}
      />
      {/* viewfinder corners */}
      {state === 'ready'
        ? ['left-4 top-4 border-l-4 border-t-4', 'right-4 top-4 border-r-4 border-t-4', 'left-4 bottom-4 border-b-4 border-l-4', 'right-4 bottom-4 border-b-4 border-r-4'].map(
            (c) => <span key={c} className={`absolute h-10 w-10 rounded-md border-white/80 ${c}`} />,
          )
        : null}
      {state !== 'ready' ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-slate-300">
          {state === 'starting' ? (
            <>
              <LoaderCircle className="h-6 w-6 animate-spin" />
              <p className="text-sm">Iniciando cámara…</p>
            </>
          ) : (
            <>
              <CameraOff className="h-6 w-6" />
              <p className="text-[13px] leading-5">{message}</p>
            </>
          )}
        </div>
      ) : null}
    </div>
  )
  },
)
