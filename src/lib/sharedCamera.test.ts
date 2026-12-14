import { afterEach, describe, expect, it, vi } from 'vitest'
import { borrowCamera, keepCameraOpen, returnCamera } from './sharedCamera'

function fakeMedia() {
  const opened: Array<{ readyState: string; muted: boolean; stop: () => void }> = []
  const getUserMedia = vi.fn(async () => {
    const track = { readyState: 'live', muted: false, stop: () => { track.readyState = 'ended' } }
    opened.push(track)
    return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream
  })
  return { media: { getUserMedia }, getUserMedia, opened }
}

afterEach(() => keepCameraOpen(false))

describe('cámara compartida del reloj', () => {
  it('con el reloj abierto pide el permiso una sola vez', async () => {
    const { media, getUserMedia, opened } = fakeMedia()
    keepCameraOpen(true)
    for (let i = 0; i < 5; i++) returnCamera(await borrowCamera(media))
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(opened[0].readyState).toBe('live')
  })

  it('dos pantallas a la vez comparten la misma petición', async () => {
    const { media, getUserMedia } = fakeMedia()
    keepCameraOpen(true)
    await Promise.all([borrowCamera(media), borrowCamera(media)])
    expect(getUserMedia).toHaveBeenCalledTimes(1)
  })

  it('si la cámara se cortó o se cambia de cámara, abre otra y apaga la anterior', async () => {
    const { media, getUserMedia, opened } = fakeMedia()
    keepCameraOpen(true)
    await borrowCamera(media)
    opened[0].stop()
    await borrowCamera(media)
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    await borrowCamera(media, true, 'environment')
    await Promise.resolve()
    expect(getUserMedia).toHaveBeenCalledTimes(3)
    expect(opened[1].readyState).toBe('ended')
  })

  it('al salir del reloj la cámara se apaga', async () => {
    const { media, opened } = fakeMedia()
    keepCameraOpen(true)
    await borrowCamera(media)
    keepCameraOpen(false)
    await Promise.resolve()
    expect(opened[0].readyState).toBe('ended')
  })

  it('fuera del reloj se apaga al cerrar cada pantalla', async () => {
    const { media, opened } = fakeMedia()
    returnCamera(await borrowCamera(media))
    expect(opened[0].readyState).toBe('ended')
  })
})
