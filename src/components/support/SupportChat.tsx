import { ChatThread } from '@/components/support/ChatThread'
import { mySupportMessages, sendSupportMessage } from '@/services/live/supportApi'

/** The signed-in company user's conversation with support. */
export function SupportChat() {
  return (
    <ChatThread
      load={mySupportMessages}
      send={sendSupportMessage}
      isMine={(m) => !m.from_platform}
      senderName={(m) => (m.from_platform ? 'Soporte NEXOTIME' : 'Tú')}
      empty="Escribe tu duda o el problema que tengas y te contestamos aquí."
      placeholder="Escribe tu mensaje"
    />
  )
}
