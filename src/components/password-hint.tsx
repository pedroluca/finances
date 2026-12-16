import { CheckCircle } from 'lucide-react'

/** Dica embaixo do campo de senha: verde quando está ok, vermelha quando não */
export function PasswordHint({ ok, okText, errorText }: { ok: boolean; okText: string; errorText: string }) {
  return ok ? (
    <span className="flex items-center gap-1 text-success">
      <CheckCircle className="w-3 h-3" /> {okText}
    </span>
  ) : (
    <span className="text-danger">{errorText}</span>
  )
}
