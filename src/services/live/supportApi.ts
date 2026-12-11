/** A company user's conversation with support (migration 019). Everything goes through database functions. */
import type { SupportMessage } from '@/lib/support'
import { supabase } from '@/lib/supabaseClient'

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('La conexión no está configurada.')
  const { data, error } = await supabase.rpc(fn, args)
  if (!error) return data as T
  const m = error.message.toLowerCase()
  if (m.includes('could not find the function')) throw new Error('El chat de soporte todavía no está activado.')
  if (m.includes('failed to fetch') || m.includes('network')) throw new Error('Sin conexión. Revisa tu Internet e inténtalo otra vez.')
  throw new Error(error.message)
}

export const mySupportMessages = () => call<SupportMessage[]>('support_my_messages')
export const sendSupportMessage = (body: string) => call<null>('support_send', { p_body: body })
export const unreadSupportReplies = () => call<number>('support_unread')
