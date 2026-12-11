/** O que o login e o cadastro passam ao abrir esta tela (o email vai na URL: ?email=) */
export type VerifyEmailState = { retryAfter?: number; emailFailed?: boolean }

/** Conta ainda sem email confirmado: vai para a tela do código */
export function verifyEmailPath(email: string) {
  return `/verify-email?email=${encodeURIComponent(email)}`
}
