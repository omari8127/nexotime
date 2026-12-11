import { PageHeader } from '@/components/shared/PageHeader'
import { SupportChat } from '@/components/support/SupportChat'
import { ContactDetails } from '@/components/welcome/Contact'
import { useDataStore } from '@/store/dataStore'

export function SupportPage() {
  const live = useDataStore((s) => s.mode === 'live')
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Ayuda y soporte" description="Escríbenos aquí. La respuesta aparece en esta misma pantalla." />
      {live ? (
        <SupportChat />
      ) : (
        <p className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
          El chat de soporte funciona con la cuenta de tu empresa. En esta demostración puedes contactarnos por teléfono.
        </p>
      )}
      <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
        <p className="mb-2 text-sm text-slate-600">¿Es urgente? Háblanos directamente.</p>
        <ContactDetails />
      </div>
    </div>
  )
}
