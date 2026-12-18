import { Fragment, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './store/auth.store'
import { FloatingTabBar, Sidebar } from './components/floating-tab-bar'
import { QuickExpenseSheet } from './components/QuickExpenseSheet'
import { ScrollToTop } from './components/ScrollToTop'
import { AppLockScreen } from './components/lock/app-lock-screen'
import { useNotificationsSync } from './components/notifications/useNotificationsInbox'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Register from './pages/Register'
import VerifyEmail from './pages/VerifyEmail'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import Dashboard from './pages/Dashboard'
import Billings from './pages/Billings'
import Cards from './pages/Cards'
import AddCard from './pages/AddCard'
import CardDetails from './pages/CardDetails'
import Settings from './pages/Settings'
import Notifications from './pages/Notifications'
import Receivables from './pages/Receivables'
import ManageAuthors from './pages/ManageAuthors'
import ManageCardOrder from './pages/settings/ManageCardOrder'
import ManageCategories from './pages/settings/ManageCategories'
import ManageSubscriptions from './pages/settings/ManageSubscriptions'
import ManagePixKeys from './pages/settings/ManagePixKeys'
import DeleteAccountFlow from './pages/settings/DeleteAccountFlow'
import Privacy from './pages/Privacy'
import DeleteAccount from './pages/DeleteAccount'

// Aberto como app (PWA na tela de início ou o app antigo em webview): a apresentação não faz sentido, vai ao login
function isInstalledApp(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true || typeof window.AndroidApp !== 'undefined'
}

// Redirect simples para o download do APK
function DownloadRedirect() {
  window.location.href = 'https://pedroluca.dev.br/downloads/Finances.apk'
  return null
}

function App() {
  const { isAuthenticated, verifyAuth } = useAuthStore()
  const { i18n } = useTranslation()

  useEffect(() => {
    verifyAuth()
  }, [verifyAuth])

  // Contador do sino de notificações
  useNotificationsSync(isAuthenticated)

  return (
    <BrowserRouter>
      {/* Trocar o idioma remonta as telas (a URL fica): nada formatado no idioma antigo sobra na tela */}
      <Fragment key={i18n.language}>
        <ScrollToTop />
        <Sidebar />

        {/* No desktop, o conteúdo das telas logadas fica à direita da barra lateral */}
        <div className={isAuthenticated ? 'lg:pl-64' : undefined}>
          <Routes>
            {/* Public Routes */}
            <Route
              path="/login"
              element={isAuthenticated ? <Navigate to="/dashboard" /> : <Login />}
            />
            <Route
              path="/register"
              element={isAuthenticated ? <Navigate to="/dashboard" /> : <Register />}
            />
            <Route
              path="/verify-email"
              element={isAuthenticated ? <Navigate to="/dashboard" /> : <VerifyEmail />}
            />
            <Route
              path="/forgot-password"
              element={isAuthenticated ? <Navigate to="/dashboard" /> : <ForgotPassword />}
            />
            <Route
              path="/reset-password"
              element={isAuthenticated ? <Navigate to="/dashboard" /> : <ResetPassword />}
            />

            {/* Protected Routes */}
            <Route
              path="/dashboard"
              element={isAuthenticated ? <Dashboard /> : <Navigate to="/login" />}
            />
            <Route
              path="/billings"
              element={isAuthenticated ? <Billings /> : <Navigate to="/login" />}
            />
            <Route
              path="/cards"
              element={isAuthenticated ? <Cards /> : <Navigate to="/login" />}
            />
            <Route
              path="/cards/new"
              element={isAuthenticated ? <AddCard /> : <Navigate to="/login" />}
            />
            <Route
              path="/cards/:cardId"
              element={isAuthenticated ? <CardDetails /> : <Navigate to="/login" />}
            />
            <Route
              path="/cards/:cardId/edit"
              element={isAuthenticated ? <AddCard /> : <Navigate to="/login" />}
            />
            <Route
              path="/notifications"
              element={isAuthenticated ? <Notifications /> : <Navigate to="/login" />}
            />
            <Route
              path="/receivables"
              element={isAuthenticated ? <Receivables /> : <Navigate to="/login" />}
            />
            <Route
              path="/settings"
              element={isAuthenticated ? <Settings /> : <Navigate to="/login" />}
            />
            <Route
              path="/settings/manage-authors"
              element={isAuthenticated ? <ManageAuthors /> : <Navigate to="/login" />}
            />
            <Route
              path="/settings/card-order"
              element={isAuthenticated ? <ManageCardOrder /> : <Navigate to="/login" />}
            />
            <Route
              path="/settings/categories"
              element={isAuthenticated ? <ManageCategories /> : <Navigate to="/login" />}
            />
            <Route
              path="/settings/subscriptions"
              element={isAuthenticated ? <ManageSubscriptions /> : <Navigate to="/login" />}
            />
            <Route
              path="/settings/pix-keys"
              element={isAuthenticated ? <ManagePixKeys /> : <Navigate to="/login" />}
            />
            <Route
              path="/settings/delete-account"
              element={isAuthenticated ? <DeleteAccountFlow /> : <Navigate to="/login" />}
            />

            {/* Public static pages */}
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/delete-account" element={<DeleteAccount />} />

            {/* Download APK */}
            <Route path="/download" element={<DownloadRedirect />} />

            {/* Default redirect */}
            {/* Logado vai para o painel; no navegador, quem não está logado vê a apresentação do app */}
            <Route
              path="/"
              element={
                isAuthenticated ? (
                  <Navigate to="/dashboard" />
                ) : isInstalledApp() ? (
                  <Navigate to="/login" />
                ) : (
                  <Landing />
                )
              }
            />

            {/* Catch all - 404 */}
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </div>

        <FloatingTabBar />
        <QuickExpenseSheet />
        <AppLockScreen />
      </Fragment>
    </BrowserRouter>
  )
}

export default App
