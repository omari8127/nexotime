import { MessageCircle, Phone } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { SALES_CONTACT } from '@/data/contact'
import { cn } from '@/lib/utils'

/** Name, number and the two ways to reach them. */
export function ContactDetails({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between', className)}>
      <div>
        <p className="text-[15px] font-semibold text-slate-900">{SALES_CONTACT.name}</p>
        <p className="text-lg font-semibold tabular-nums text-slate-900">{SALES_CONTACT.phone}</p>
      </div>
      <div className="flex gap-2">
        <a
          href={SALES_CONTACT.whatsapp}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-200"
        >
          <MessageCircle className="h-4 w-4" />
          WhatsApp
        </a>
        <a
          href={`tel:${SALES_CONTACT.tel}`}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-200"
        >
          <Phone className="h-4 w-4" />
          Llamar
        </a>
      </div>
    </div>
  )
}

export function ContactDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white text-slate-900">
        <DialogTitle>Contáctanos</DialogTitle>
        <DialogDescription className="mt-1 text-slate-600">
          Escríbenos o llámanos y te ayudamos a empezar.
        </DialogDescription>
        <ContactDetails className="mt-5 sm:flex-col sm:items-stretch" />
      </DialogContent>
    </Dialog>
  )
}
