import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Hourglass, Loader2 } from 'lucide-react'
import { isSupabaseConfigured } from './lib/supabase'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { canAccessAny, homePathForRoles } from './auth/roles'

import ConfigNotice from './components/ConfigNotice'
import Layout from './components/Layout'
import AccessDenied from './components/AccessDenied'
import Login from './pages/Login'
import { Button, ToastProvider } from './ui'

// Pages load on demand so the first visit only downloads what it needs.
const Dashboard = lazy(() => import('./pages/Dashboard'))
const DirectorDashboard = lazy(() => import('./pages/DirectorDashboard'))
const Production = lazy(() => import('./pages/Production'))
const DailyProduction = lazy(() => import('./pages/DailyProduction'))
const WeeklyTracker = lazy(() => import('./pages/WeeklyTracker'))
const HourlyTracker = lazy(() => import('./pages/HourlyTracker'))
const RawMaterials = lazy(() => import('./pages/RawMaterials'))
const FinishedProducts = lazy(() => import('./pages/FinishedProducts'))
const StockMovements = lazy(() => import('./pages/StockMovements'))
const BinBook = lazy(() => import('./pages/BinBook'))
const StaffPage = lazy(() => import('./pages/staff/StaffPage'))
const TeamsPage = lazy(() => import('./pages/teams/TeamsPage'))
const CatalogPage = lazy(() => import('./pages/settings/CatalogPage'))
const OverviewPage = lazy(() => import('./pages/overview/OverviewPage'))
const OrdersPage = lazy(() => import('./pages/orders/OrdersPage'))
const OrderDetail = lazy(() => import('./pages/orders/OrderDetail'))
const RecordPage = lazy(() => import('./pages/record/RecordPage'))
const WorkRecordsPage = lazy(() => import('./pages/records/WorkRecordsPage'))
const TeamBoard = lazy(() => import('./pages/teams/TeamBoard'))
const StaffProfile = lazy(() => import('./pages/staff/StaffProfile'))
const StorePage = lazy(() => import('./pages/store/StorePage'))
const ItemDetail = lazy(() => import('./pages/store/ItemDetail'))
const StoreHistory = lazy(() => import('./pages/store/StoreHistory'))
const NotificationsPage = lazy(() => import('./pages/settings/NotificationsPage'))
const Attendance = lazy(() => import('./pages/Attendance'))
const Sales = lazy(() => import('./pages/Sales'))
const Customers = lazy(() => import('./pages/Customers'))
const Suppliers = lazy(() => import('./pages/Suppliers'))
const Finances = lazy(() => import('./pages/Finances'))
const PowerOutage = lazy(() => import('./pages/PowerOutage'))
const Reports = lazy(() => import('./pages/Reports'))
const ImportCenter = lazy(() => import('./pages/ImportCenter'))
const UserManagement = lazy(() => import('./pages/UserManagement'))

function Spinner() {
  return (
    <div className="grid min-h-screen place-items-center bg-canvas">
      <Loader2 className="animate-spin text-brand" size={32} />
    </div>
  )
}

// Shown inside the layout while a page's code downloads.
function PageLoading() {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <Loader2 className="animate-spin text-brand" size={28} />
    </div>
  )
}

// Route-level access guard.
function Guard({ pageKey, children }) {
  const { roles } = useAuth()
  if (!canAccessAny(roles, pageKey)) return <AccessDenied />
  return <Suspense fallback={<PageLoading />}>{children}</Suspense>
}

// Index route: overview for those who can see it, else their first allowed page.
function RoleHome() {
  const { roles } = useAuth()
  if (canAccessAny(roles, 'overview')) return <Suspense fallback={<PageLoading />}><OverviewPage /></Suspense>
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
  { path: '/records', key: 'records', el: <WorkRecordsPage /> },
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

// Signed in, but no role yet: nothing to show until an admin assigns one.
function WaitingForAccess() {
  const { profile, user, signOut, refreshProfile } = useAuth()
  return (
    <div className="grid min-h-screen place-items-center bg-canvas p-6">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-warn-soft text-warn"><Hourglass size={22} /></div>
        <h1 className="mt-4 text-xl font-bold text-ink">Waiting for access</h1>
        <p className="mt-2 text-sm text-ink-3">
          You're signed in as <span className="font-medium text-ink">{profile?.email || user?.email}</span>.
          An administrator needs to give your account a role in Users &amp; Roles before you can use the app.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="secondary" onClick={() => refreshProfile()}>Check again</Button>
          <Button variant="ghost" onClick={() => signOut()}>Sign out</Button>
        </div>
      </div>
    </div>
  )
}

function Shell() {
  const { loading, session, roles } = useAuth()
  if (loading) return <Spinner />
  if (!session) return <Login />
  if (!roles.length) return <WaitingForAccess />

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
