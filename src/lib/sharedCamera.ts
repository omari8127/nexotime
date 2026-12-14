import { openCamera } from '@/lib/camera'

/**
 * One camera for every screen that needs it (badge reader, face, entry photo).
 *
 * Each screen used to open the camera and switch it off when it closed. iPadOS asks for permission
 * again when a page asks for the camera again, so a person clocking in was asked every time. The reloj
 * now keeps it open while it is on screen (nothing is read or saved between registrations); everywhere
 * else it is still switched off as soon as the screen that used it closes.
 */
type Facing = 'user' | 'environment'
type Media = Pick<MediaDevices, 'getUserMedia'>

let keepOpen = false
let current: { key: string; request: Promise<MediaStream> } | null = null

const stop = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop())
const usable = (stream: MediaStream) => stream.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted)

export async function borrowCamera(media: Media, hd = true, facingMode: Facing = 'user'): Promise<MediaStream> {
  if (!keepOpen) return openCamera(media, hd, facingMode)
  const key = `${facingMode}:${hd}`
  if (current?.key === key) {
    const stream = await current.request.catch(() => undefined)
    if (stream && usable(stream)) return stream
  }
  dropCamera()
  const request = openCamera(media, hd, facingMode)
  current = { key, request }
  // A refusal is not remembered: the next screen asks again.
  request.catch(() => {
    if (current?.request === request) current = null
  })
  return request
}

/** What a screen calls when it closes. The camera of the reloj stays open for the next person. */
export function returnCamera(stream: MediaStream) {
  if (!keepOpen) stop(stream)
}

function dropCamera() {
  const old = current
  current = null
  void old?.request.then(stop, () => undefined)
}

/** The reloj turns this on while it is open; turning it off switches the camera off. */
export function keepCameraOpen(on: boolean) {
  keepOpen = on
  if (!on) dropCamera()
}
