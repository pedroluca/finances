import { i18n } from '../i18n';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '../types/database';
import { phpApiRequest, setUnauthorizedHandler } from '../lib/api';
import { syncPendingPlayerId } from '../lib/onesignal';

/** Resultado do login, do cadastro e da confirmação do email */
export interface AuthResult {
  success: boolean;
  message?: string;
  /** A conta existe, mas o email ainda não foi confirmado: ir para a tela do código */
  needsVerification?: boolean;
  /** Email da conta como ficou gravado (para a tela do código) */
  email?: string;
  /** Segundos até poder pedir outro código */
  retryAfter?: number;
  /** O email com o código não saiu (dá para reenviar) */
  emailFailed?: boolean;
  /** Código vencido ou tentativas esgotadas: pedir outro */
  expired?: boolean;
  /** O email já estava confirmado: é só entrar com a senha */
  alreadyVerified?: boolean;
  /** Pedido de código: false quando ainda estava na espera (o código anterior continua valendo) */
  sent?: boolean;
  /** A senha da conta digitada está errada (trocar senha ou email nas configurações) */
  wrongPassword?: boolean;
}

type SessionUser = Omit<User, 'password_hash'>;

type AuthResponse = {
  success: boolean;
  user?: SessionUser;
  token?: string;
  message?: string;
  needs_verification?: boolean;
  email?: string;
  retry_after?: number;
  email_failed?: boolean;
  expired?: boolean;
  already_verified?: boolean;
  sent?: boolean;
  wrong_password?: boolean;
};

/** Resposta da API sem sessão aberta → resultado para as telas */
function failure(response: AuthResponse, fallback: string): AuthResult {
  return {
    success: false,
    message: response.message || fallback,
    needsVerification: !!response.needs_verification,
    email: response.email,
    retryAfter: response.retry_after,
    emailFailed: !!response.email_failed,
    expired: !!response.expired,
    alreadyVerified: !!response.already_verified,
    wrongPassword: !!response.wrong_password,
  };
}

interface AuthState {
  user: SessionUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  // Actions
  login: (email: string, password: string) => Promise<AuthResult>;
  /** Conta nova: o servidor manda o código por email e a sessão só abre no verifyEmail */
  register: (name: string, email: string, password: string, confirmPassword: string) => Promise<AuthResult>;
  /** Confere o código de 6 dígitos do email e abre a sessão */
  verifyEmail: (email: string, code: string) => Promise<AuthResult>;
  resendVerificationCode: (email: string) => Promise<AuthResult>;
  /** Esqueci minha senha: manda o código (serve também para pedir outro) */
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  /** Código + senha nova: troca a senha, sai dos outros aparelhos e abre a sessão aqui */
  resetPassword: (email: string, code: string, password: string) => Promise<AuthResult>;
  /** Configurações: troca a senha (este navegador continua na conta, os outros aparelhos saem) */
  changePassword: (currentPassword: string, newPassword: string) => Promise<AuthResult>;
  /**
   * Configurações: exclui a conta na hora (senha + motivo opcional), limpa o navegador e vai para
   * /login?deleted=1. O motivo vai para um registro sem dados pessoais (account_deletions)
   */
  deleteAccount: (password: string, reasons: string[], comment: string) => Promise<AuthResult>;
  /** Configurações: manda o código para o email novo (serve também para pedir outro) */
  requestEmailChange: (newEmail: string, password: string) => Promise<AuthResult>;
  /** Configurações: confere o código do email novo, que passa a valer */
  confirmEmailChange: (code: string) => Promise<AuthResult>;
  logout: () => void;
  verifyAuth: () => Promise<void>;
  updateUser: (user: Omit<User, 'password_hash'>) => void;
  completeOnboarding: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => {
      /** Abre a sessão se a resposta trouxe usuário e token (login, ou o código confirmado) */
      const openSession = (response: AuthResponse): boolean => {
        if (!response.success || !response.user || !response.token) return false;
        set({ user: response.user, token: response.token, isAuthenticated: true });
        // Sincroniza o Player ID do OneSignal pendente (recebido antes do login)
        syncPendingPlayerId();
        return true;
      };

      return {
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,

      login: async (email, password) => {
        set({ isLoading: true });
        try {
          const response: AuthResponse = await phpApiRequest('auth.php?action=login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
          });
          set({ isLoading: false });
          if (openSession(response)) return { success: true };
          return failure(response, i18n.t('auth.loginError'));
        } catch {
          set({ isLoading: false });
          return {
            success: false,
            message: i18n.t('auth.loginError'),
          };
        }
      },

      register: async (name, email, password, confirmPassword) => {
        set({ isLoading: true });
        try {
          const response: AuthResponse = await phpApiRequest('auth.php?action=register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password, confirmPassword })
          });
          set({ isLoading: false });
          // Servidor de antes da confirmação por email devolve a sessão direto
          if (openSession(response)) return { success: true };
          return failure(response, i18n.t('auth.registerError'));
        } catch {
          set({ isLoading: false });
          return {
            success: false,
            message: i18n.t('auth.registerError'),
          };
        }
      },

      verifyEmail: async (email, code) => {
        try {
          const response: AuthResponse = await phpApiRequest('auth.php?action=verifyEmail', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, code }),
          });
          if (openSession(response)) return { success: true };
          return failure(response, i18n.t('auth.verify.error'));
        } catch (error) {
          return { success: false, message: error instanceof Error ? error.message : i18n.t('auth.verify.error') };
        }
      },

      resendVerificationCode: async (email) => {
        try {
          const response: AuthResponse = await phpApiRequest('auth.php?action=resendCode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
          });
          if (response.success) return { success: true, retryAfter: response.retry_after };
          return failure(response, i18n.t('auth.verify.sendFailed'));
        } catch (error) {
          return { success: false, message: error instanceof Error ? error.message : i18n.t('auth.verify.sendFailed') };
        }
      },

      requestPasswordReset: async (email) => {
        try {
          const response: AuthResponse = await phpApiRequest('auth.php?action=forgotPassword', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
          });
          if (response.success) {
            return { success: true, email: response.email, retryAfter: response.retry_after, sent: response.sent };
          }
          return failure(response, i18n.t('auth.forgot.error'));
        } catch (error) {
          return { success: false, message: error instanceof Error ? error.message : i18n.t('auth.forgot.error') };
        }
      },

      resetPassword: async (email, code, password) => {
        try {
          const response: AuthResponse = await phpApiRequest('auth.php?action=resetPassword', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, code, password }),
          });
          if (openSession(response)) return { success: true };
          return failure(response, i18n.t('auth.reset.error'));
        } catch (error) {
          return { success: false, message: error instanceof Error ? error.message : i18n.t('auth.reset.error') };
        }
      },

      changePassword: async (currentPassword, newPassword) => {
        try {
          const response: AuthResponse = await phpApiRequest('auth.php?action=changePassword', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
          });
          if (response.success) return { success: true };
          return failure(response, i18n.t('account.password.error'));
        } catch (error) {
          return { success: false, message: error instanceof Error ? error.message : i18n.t('account.password.error') };
        }
      },

      deleteAccount: async (password, reasons, comment) => {
        try {
          const response: AuthResponse = await phpApiRequest('auth.php?action=deleteAccount', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password, reasons, comment: comment.trim(), platform: 'web' }),
          });
          if (!response.success) return failure(response, i18n.t('deleteAccount.error'));
          // Mesma limpeza do logout, sem revogar o token (o servidor já apagou as sessões); a tela
          // de entrar mostra que a conta foi excluída
          set({ user: null, token: null, isAuthenticated: false });
          localStorage.clear();
          window.location.href = '/login?deleted=1';
          return { success: true };
        } catch (error) {
          return { success: false, message: error instanceof Error ? error.message : i18n.t('deleteAccount.error') };
        }
      },

      requestEmailChange: async (newEmail, password) => {
        try {
          const response: AuthResponse = await phpApiRequest('auth.php?action=requestEmailChange', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ new_email: newEmail, password }),
          });
          if (response.success) {
            return { success: true, email: response.email, retryAfter: response.retry_after, sent: response.sent };
          }
          return failure(response, i18n.t('account.email.sendError'));
        } catch (error) {
          return { success: false, message: error instanceof Error ? error.message : i18n.t('account.email.sendError') };
        }
      },

      confirmEmailChange: async (code) => {
        try {
          const response: AuthResponse = await phpApiRequest('auth.php?action=confirmEmailChange', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code }),
          });
          if (response.success && response.user) {
            set({ user: response.user });
            return { success: true, email: response.user.email };
          }
          return failure(response, i18n.t('account.email.error'));
        } catch (error) {
          return { success: false, message: error instanceof Error ? error.message : i18n.t('account.email.error') };
        }
      },

      logout: () => {
        // Encerra a sessão também no servidor. keepalive: a página recarrega logo abaixo e o
        // pedido precisa sobreviver a isso. O token é lido agora, antes de limpar o storage.
        if (get().token) {
          phpApiRequest('auth.php?action=logout', { method: 'POST', keepalive: true }).catch(() => {});
        }
        set({
          user: null,
          token: null,
          isAuthenticated: false,
        });
        // Limpar COMPLETAMENTE o localStorage
        localStorage.clear();
        // Forçar reload completo da página para garantir que nada fique em cache
        window.location.href = '/login';
      },

      verifyAuth: async () => {
        const { token } = get();

        if (!token) {
          set({ isAuthenticated: false, user: null });
          return;
        }

        try {
          const response = await phpApiRequest('auth.php?action=verify', {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${token}` }
          });

          if (response.success && response.user) {
            set({
              user: response.user,
              isAuthenticated: true,
            });
          } else {
            // NÃO fazer logout automático - apenas desautenticar
            set({
              user: null,
              token: null,
              isAuthenticated: false,
            });
          }
        } catch (error) {
          // Erro de rede: mantém a sessão (pode ser passageiro). Um 401 já tirou da conta
          // pelo setUnauthorizedHandler lá embaixo.
          console.error('Erro ao verificar autenticação:', error);
        }
      },

      updateUser: (user) => {
        set({ user });
      },

      completeOnboarding: async () => {
        const { token, user } = get();
        if (!token || !user) return;

        set({ user: { ...user, onboarding_completed: true } });

        try {
          await phpApiRequest('auth.php?action=completeOnboarding', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` },
          });
        } catch (error) {
          console.error('Erro ao concluir onboarding:', error);
        }
      },
    };
    },
    {
      name: 'auth-storage',
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

// Servidor recusou a sessão (401) em qualquer chamada: sai da conta
setUnauthorizedHandler(() => useAuthStore.getState().logout());
