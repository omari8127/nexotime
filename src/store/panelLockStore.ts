import { create } from 'zustand'

/**
 * Whether the code of the company's panel has been typed in THIS visit. It lives only in memory on purpose:
 * reloading the page, or leaving the panel (the welcome page, the reloj, the portal) closes it again, so every
 * entry to the panel asks for the code.
 */
interface PanelLockState {
  unlocked: boolean
  unlock: () => void
  lock: () => void
}

export const usePanelLock = create<PanelLockState>((set) => ({
  unlocked: false,
  unlock: () => set({ unlocked: true }),
  lock: () => set({ unlocked: false }),
}))
