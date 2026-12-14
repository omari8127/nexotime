import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { panelSession } from '@/lib/sessionKeep'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** True when the app has real Supabase credentials configured. When false,
 *  the app runs purely on local mock data — no login, no network, no risk of
 *  a half-configured connection breaking the demo. */
export const isSupabaseConfigured = Boolean(url && anonKey)

// The link of "recuperar contraseña" signs in by itself, on whatever computer it is opened: not kept.
// (Read before the client exists: it consumes the address.)
if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) panelSession.beginSignIn(false)

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url as string, anonKey as string, {
      auth: {
        // Kept on the device or only for this tab: see lib/sessionKeep.
        storage: panelSession.storage,
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null
