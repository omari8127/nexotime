export const SUPPORT_MAX_CHARS = 2000

export interface SupportMessage {
  id: string
  from_platform: boolean
  body: string
  created_at: string
  /** Who wrote it. Only sent to the platform owner's panel. */
  author_name?: string
}

/** One conversation in the owner's inbox (public.platform_support_threads). */
export interface SupportThread {
  user_id: string
  company_name: string
  user_name: string | null
  user_email: string | null
  last_at: string
  last_body: string
  unread: number
}

export const when = (iso: string) =>
  new Date(iso).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
