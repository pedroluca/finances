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
