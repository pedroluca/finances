import { i18n } from '../i18n';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '../types/database';
import { phpApiRequest, setUnauthorizedHandler } from '../lib/api';
import { syncPendingPlayerId } from '../lib/onesignal';

interface AuthState {
  user: Omit<User, 'password_hash'> | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  // Actions
  login: (email: string, password: string) => Promise<{ success: boolean; message?: string }>;
  register: (name: string, email: string, password: string, confirmPassword: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => void;
  verifyAuth: () => Promise<void>;
  updateUser: (user: Omit<User, 'password_hash'>) => void;
  completeOnboarding: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,

      login: async (email, password) => {
        set({ isLoading: true });
        try {
          const response = await phpApiRequest('auth.php?action=login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
          });
          if (response.success && response.user && response.token) {
            set({
              user: response.user,
              token: response.token,
              isAuthenticated: true,
              isLoading: false,
            });
            // Sincroniza o Player ID do OneSignal pendente (recebido antes do login)
            syncPendingPlayerId();
            return { success: true };
          }
          set({ isLoading: false });
          return {
            success: false,
            message: response.message || i18n.t('auth.loginError'),
          };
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
          const response = await phpApiRequest('auth.php?action=register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password, confirmPassword })
          });
          if (response.success && response.user && response.token) {
            set({
              user: response.user,
              token: response.token,
              isAuthenticated: true,
              isLoading: false,
            });
            return { success: true };
          }
          set({ isLoading: false });
          return {
            success: false,
            message: response.message || i18n.t('auth.registerError'),
          };
        } catch {
          set({ isLoading: false });
          return {
            success: false,
            message: i18n.t('auth.registerError'),
          };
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
    }),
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
