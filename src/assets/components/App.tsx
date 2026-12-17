import { lazy, Suspense } from 'react'
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom'
import LoginPage from './LoginPage'
import ProtectedRoute from './ProtectedRoute'
import AdminProtectedRoute from './admin/AdminProtectedRoute'

// Loaded after sign-in, so the login page doesn't download Firestore or the dashboard
const Dashboard = lazy(() => import('./Dashboard'))
const StockAlertPage = lazy(() => import('./StockAlertPage'))
const GiftcardAlertPage = lazy(() => import('./GiftcardAlertPage'))
const MyRequestsPage = lazy(() => import('./myRequests/MyRequestsPage'))
const SettingsPage = lazy(() => import('./SettingsPage'))
const AdminLayout = lazy(() => import('./admin/AdminLayout'))
const AdminRequestsPage = lazy(() => import('./admin/AdminRequestsPage'))
const AdminSystemPage = lazy(() => import('./admin/AdminSystemPage'))
const AuthActionPage = lazy(() => import('./AuthActionPage'))

const loading = (
  <div className="d-flex justify-content-center align-items-center min-vh-100">
    <p className="text-muted">Loading...</p>
  </div>
)

const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    // Firebase's account email links (password reset, email verification)
    path: '/auth/action',
    element: <Suspense fallback={loading}><AuthActionPage /></Suspense>,
  },
  {
    path: '/admin',
    element: (
      <AdminProtectedRoute>
        <Suspense fallback={loading}>
          <AdminLayout />
        </Suspense>
      </AdminProtectedRoute>
    ),
    children: [
      { index: true, element: <Navigate to="requests" replace /> },
      { path: 'requests', element: <AdminRequestsPage /> },
      { path: 'system', element: <AdminSystemPage /> },
    ],
  },
  {
    path: '/dashboard',
    element: (
      <ProtectedRoute>
        <Suspense fallback={loading}>
          <Dashboard />
        </Suspense>
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <Navigate to="stocks" replace /> },
      { path: 'stocks', element: <StockAlertPage /> },
      { path: 'giftcards', element: <GiftcardAlertPage /> },
      { path: 'requests', element: <MyRequestsPage /> },
      { path: 'settings', element: <SettingsPage /> },
    ],
  },
  {
    path: '/',
    element: <Navigate to="/dashboard" replace />,
  },
])

function App() {
  return <RouterProvider router={router} />
}

export default App