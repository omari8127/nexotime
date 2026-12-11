import { describe, expect, it } from 'vitest'
import { IDLE_LIMIT_MS, IDLE_WARNING_MS, idleState, secondsLeft } from '@/lib/idle'

describe('idleState', () => {
  it('stays active while the person is working', () => {
    expect(idleState(1_000, 1_000)).toBe('active')
    expect(idleState(IDLE_LIMIT_MS - IDLE_WARNING_MS - 1, 0)).toBe('active')
  })
  it('warns during the last minute', () => {
    expect(idleState(IDLE_LIMIT_MS - IDLE_WARNING_MS, 0)).toBe('warning')
    expect(idleState(IDLE_LIMIT_MS - 1, 0)).toBe('warning')
  })
  it('expires at the limit, also after the computer slept for hours', () => {
    expect(idleState(IDLE_LIMIT_MS, 0)).toBe('expired')
    expect(idleState(8 * 3_600_000, 0)).toBe('expired')
  })
  it('counts the seconds left', () => {
    expect(secondsLeft(IDLE_LIMIT_MS - 30_000, 0)).toBe(30)
    expect(secondsLeft(IDLE_LIMIT_MS + 5, 0)).toBe(0)
  })
})
