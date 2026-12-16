/** O que a tela "Esqueci minha senha" passa para a do código (o email vai na URL: ?email=) */
export type ResetPasswordState = { retryAfter?: number }

/** Tela para pedir o código; traz o email já digitado no login, se houver */
export function forgotPasswordPath(email?: string) {
  const value = email?.trim()
  return value ? `/forgot-password?email=${encodeURIComponent(value)}` : '/forgot-password'
}

/** Tela do código com a senha nova */
export function resetPasswordPath(email: string) {
  return `/reset-password?email=${encodeURIComponent(email)}`
}
