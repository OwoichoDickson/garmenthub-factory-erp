import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { isSupabaseConfigured } from './lib/supabase'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { canAccessAny, homePathForRoles } from './auth/roles'

import ConfigNotice from './components/ConfigNotice'
import Layout from './components/Layout'
import AccessDenied from './components/AccessDenied'
import Login from './pages/Login'

import Dashboard from './pages/Dashboard'
import DirectorDashboard from './pages/DirectorDashboard'
import Production from './pages/Production'
import DailyProduction from './pages/DailyProduction'
import WeeklyTracker from './pages/WeeklyTracker'
import HourlyTracker from './pages/HourlyTracker'
import RawMaterials from './pages/RawMaterials'
import FinishedProducts from './pages/FinishedProducts'
import StockMovements from './pages/StockMovements'
import BinBook from './pages/BinBook'
import StaffPage from './pages/staff/StaffPage'
import TeamsPage from './pages/teams/TeamsPage'
import CatalogPage from './pages/settings/CatalogPage'
import { ToastProvider } from './ui'
import OverviewPage from './pages/overview/OverviewPage'
import OrdersPage from './pages/orders/OrdersPage'
import OrderDetail from './pages/orders/OrderDetail'
import RecordPage from './pages/record/RecordPage'
import TeamBoard from './pages/teams/TeamBoard'
import StaffProfile from './pages/staff/StaffProfile'
import StorePage from './pages/store/StorePage'
import ItemDetail from './pages/store/ItemDetail'
import StoreHistory from './pages/store/StoreHistory'
import NotificationsPage from './pages/settings/NotificationsPage'
import Attendance from './pages/Attendance'
import Sales from './pages/Sales'
import Customers from './pages/Customers'
import Suppliers from './pages/Suppliers'
import Finances from './pages/Finances'
import PowerOutage from './pages/PowerOutage'
import Reports from './pages/Reports'
import ImportCenter from './pages/ImportCenter'
import UserManagement from './pages/UserManagement'

function Spinner() {
  return (
    <div className="grid min-h-screen place-items-center bg-canvas">
      <Loader2 className="animate-spin text-brand" size={32} />
    </div>
  )
}

// Route-level access guard.
function Guard({ pageKey, children }) {
  const { roles } = useAuth()
  return canAccessAny(roles, pageKey) ? children : <AccessDenied />
}

// Index route: overview for those who can see it, else their first allowed page.
function RoleHome() {
  const { roles } = useAuth()
  if (canAccessAny(roles, 'overview')) return <OverviewPage />
  return <Navigate to={homePathForRoles(roles)} replace />
}

const ROUTES = [
  { path: '/classic', key: 'dashboard', el: <Dashboard /> },
  { path: '/orders', key: 'orders', el: <OrdersPage /> },
  { path: '/orders/:id', key: 'orders', el: <OrderDetail /> },
  { path: '/record', key: 'record', el: <RecordPage /> },
  { path: '/teams/:id', key: 'teams', el: <TeamBoard /> },
  { path: '/staff/:id', key: 'staff', el: <StaffProfile /> },
  { path: '/store', key: 'store', el: <StorePage /> },
  { path: '/store/items/:id', key: 'store', el: <ItemDetail /> },
  { path: '/store/history', key: 'store', el: <StoreHistory /> },
  { path: '/settings/notifications', key: 'notifications', el: <NotificationsPage /> },
  { path: '/DirectorDashboard', key: 'director', el: <DirectorDashboard /> },
  { path: '/Production', key: 'production', el: <Production /> },
  { path: '/DailyProduction', key: 'daily', el: <DailyProduction /> },
  { path: '/WeeklyTracker', key: 'weekly', el: <WeeklyTracker /> },
  { path: '/HourlyTracker', key: 'hourly', el: <HourlyTracker /> },
  { path: '/RawMaterials', key: 'raw', el: <RawMaterials /> },
  { path: '/FinishedProducts', key: 'finished', el: <FinishedProducts /> },
  { path: '/StockMovements', key: 'movements', el: <StockMovements /> },
  { path: '/BinBook', key: 'bin', el: <BinBook /> },
  { path: '/staff', key: 'staff', el: <StaffPage /> },
  { path: '/teams', key: 'teams', el: <TeamsPage /> },
  { path: '/settings/products', key: 'catalog', el: <CatalogPage /> },
  { path: '/Attendance', key: 'attendance', el: <Attendance /> },
  { path: '/Sales', key: 'sales', el: <Sales /> },
  { path: '/Customers', key: 'customers', el: <Customers /> },
  { path: '/Suppliers', key: 'suppliers', el: <Suppliers /> },
  { path: '/Finances', key: 'finances', el: <Finances /> },
  { path: '/PowerOutage', key: 'power', el: <PowerOutage /> },
  { path: '/Reports', key: 'reports', el: <Reports /> },
  { path: '/ImportCenter', key: 'import', el: <ImportCenter /> },
  { path: '/UserManagement', key: 'users', el: <UserManagement /> },
]

function Shell() {
  const { loading, session } = useAuth()
  if (loading) return <Spinner />
  if (!session) return <Login />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<RoleHome />} />
        {ROUTES.map((r) => (
          <Route key={r.path} path={r.path} element={<Guard pageKey={r.key}>{r.el}</Guard>} />
        ))}
        <Route path="/Workers" element={<Navigate to="/staff" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  if (!isSupabaseConfigured) return <ConfigNotice />
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Shell />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
