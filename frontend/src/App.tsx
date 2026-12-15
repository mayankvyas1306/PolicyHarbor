import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { useAuth } from './auth/AuthContext'
import ProtectedRoute from './auth/ProtectedRoute'
import AdminRoute from './auth/AdminRoute'
import Chat from './pages/Chat'
import NotFound from './pages/NotFound'
import AppShell from './components/AppShell'
import AuthenticationLayout from './components/AuthenticationLayout'
import { Spinner } from './components/UI'

const AdminDocuments = lazy(() => import('./pages/AdminDocuments'))
const AdminInsights = lazy(() => import('./pages/AdminInsights'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))

export default function App() {
  const { user, booting } = useAuth()
  if (booting) return <div className="min-h-screen grid place-items-center"><div className="spinner" aria-label="Loading" /></div>
  return <>
    <Toaster position="top-right" richColors />
    <Suspense fallback={<div className="grid min-h-48 place-items-center"><Spinner /></div>}><Routes>
      <Route path="/login" element={user ? <Navigate to="/chat" replace /> : <AuthenticationLayout><Login /></AuthenticationLayout>} />
      <Route path="/register" element={user ? <Navigate to="/chat" replace /> : <AuthenticationLayout><Register /></AuthenticationLayout>} />
      <Route element={<ProtectedRoute />}><Route element={<AppShell />}>
        <Route path="/" element={<Navigate to="/chat" replace />} />
        <Route path="/chat" element={<Chat />} />
        <Route element={<AdminRoute />}>
          <Route path="/admin/documents" element={<AdminDocuments />} />
          <Route path="/admin/insights" element={<AdminInsights />} />
        </Route>
      </Route></Route>
      <Route path="*" element={<NotFound />} />
    </Routes></Suspense>
  </>
}
