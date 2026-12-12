import { useState, type FormEvent } from 'react'
import { KeyRound, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { pinProblem } from '@/lib/pin'

const digitsOnly = (v: string) => v.replace(/\D/g, '').slice(0, 4)

/**
 * The employee chooses their own PIN from their phone. Nobody else knows it afterwards unless they
 * say it; the same PIN opens the portal and checks in at the company's clock.
 */
export function ChangePinDialog({
  open,
  firstTime,
  employeeNumber,
  onSubmit,
  onClose,
}: {
  open: boolean
  /** Offered on their first visit: says why, and can be skipped. */
  firstTime: boolean
  employeeNumber: string
  onSubmit: (oldPin: string, newPin: string) => Promise<void>
  onClose: () => void
}) {
  const [oldPin, setOldPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const problem =
      oldPin.length !== 4
        ? 'Escribe tu PIN actual (4 números).'
        : (pinProblem(newPin, employeeNumber, oldPin) ?? (newPin !== again ? 'Los dos PIN nuevos no son iguales.' : null))
    if (problem) return setError(problem)
    setBusy(true)
    setError('')
    try {
      await onSubmit(oldPin, newPin)
      setOldPin('')
      setNewPin('')
      setAgain('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el PIN.')
    } finally {
      setBusy(false)
    }
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void, autoComplete: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="password"
        inputMode="numeric"
        autoComplete={autoComplete}
        maxLength={4}
        value={value}
        onChange={(e) => {
          set(digitsOnly(e.target.value))
          setError('')
        }}
        className="text-center font-mono text-lg tracking-[0.5em]"
      />
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white">
            <KeyRound className="h-5 w-5" />
          </div>
          <DialogTitle>{firstTime ? 'Elige tu propio PIN' : 'Cambiar mi PIN'}</DialogTitle>
          <DialogDescription>
            {firstTime
              ? 'Hoy tu PIN lo puso tu empresa. Elige uno que solo tú sepas: con él entras aquí y checas en el reloj.'
              : 'Con este PIN entras aquí y checas en el reloj de tu empresa. No se lo compartas a nadie.'}{' '}
            Usa 4 números que no sean fáciles de adivinar (nada de 1234 ni 0000).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          {field('pin-actual', 'PIN actual', oldPin, setOldPin, 'current-password')}
          {field('pin-nuevo', 'PIN nuevo', newPin, setNewPin, 'new-password')}
          {field('pin-repetir', 'Escribe el PIN nuevo otra vez', again, setAgain, 'new-password')}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              {firstTime ? 'Ahora no' : 'Cancelar'}
            </Button>
            <Button type="submit" disabled={busy || !oldPin || !newPin || !again}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Guardar PIN
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
