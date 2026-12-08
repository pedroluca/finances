import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
// Antes do App: o idioma precisa estar pronto no primeiro render
import './i18n'
import App from './app'
import { ThemeProvider } from './contexts/ThemeContext'
import { ToastProvider } from './components/Toast'
import { initOneSignal } from './lib/onesignal'
import { initAppLock } from './lib/app-lock'

// Registra o receiver global do OneSignal o quanto antes
initOneSignal();
// Bloqueio com PIN: tempo sem uso, sair da aba e as outras abas
initAppLock();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <App />
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
)
