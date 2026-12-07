/**
 * Navigation + role-based access. The sidebar renders NAV filtered through
 * canAccessAny(roles, key); routes are guarded with the same check.
 * `legacy: true` marks pages not yet redesigned (rendered inside the .legacy colour scope).
 */

export const ROLE_LABELS = {
  admin: 'Administrator',
  factory_admin: 'Factory Admin',
  manager: 'Production Manager',
  director: 'Director',
  supervisor: 'Supervisor',
  recorder: 'Recorder',
  team_lead: 'Team Lead',
  office_admin: 'Office Admin',
  storekeeper: 'Storekeeper',
  floor_assistant: 'Floor Assistant',
}

export const FULL_ACCESS_ROLES = ['admin', 'factory_admin', 'manager']

// page key -> { path, label, icon (lucide name), group }
export const NAV = [
  { key: 'overview', path: '/', label: 'Overview', icon: 'LayoutDashboard', group: 'Overview' },
  { key: 'director', path: '/DirectorDashboard', label: "Director's View", icon: 'Eye', group: 'Overview', legacy: true },

  { key: 'orders', path: '/orders', label: 'Orders', icon: 'ClipboardCheck', group: 'Production' },
  { key: 'record', path: '/record', label: 'Record work', icon: 'PenLine', group: 'Production' },
  { key: 'production', path: '/Production', label: 'Production Orders', icon: 'Factory', group: 'Production', legacy: true },
  { key: 'daily', path: '/DailyProduction', label: 'Daily Production', icon: 'ClipboardList', group: 'Production', legacy: true },
  { key: 'weekly', path: '/WeeklyTracker', label: 'Weekly Tracker', icon: 'CalendarRange', group: 'Production', legacy: true },
  { key: 'hourly', path: '/HourlyTracker', label: 'Hourly Tracker', icon: 'Timer', group: 'Production', legacy: true },

  { key: 'staff', path: '/staff', label: 'Staff', icon: 'Users', group: 'People' },
  { key: 'teams', path: '/teams', label: 'Teams', icon: 'UsersRound', group: 'People' },
  { key: 'attendance', path: '/Attendance', label: 'Attendance', icon: 'CalendarCheck', group: 'People', legacy: true },

  { key: 'store', path: '/store', label: 'Store inventory', icon: 'Warehouse', group: 'Store' },
  { key: 'finished', path: '/FinishedProducts', label: 'Finished Products', icon: 'Shirt', group: 'Store', legacy: true },

  { key: 'sales', path: '/Sales', label: 'Sales / POS', icon: 'ShoppingCart', group: 'Commerce', legacy: true },
  { key: 'customers', path: '/Customers', label: 'Customers', icon: 'UserSquare', group: 'Commerce', legacy: true },
  { key: 'suppliers', path: '/Suppliers', label: 'Suppliers', icon: 'Truck', group: 'Commerce', legacy: true },

  { key: 'finances', path: '/Finances', label: 'Finances', icon: 'Wallet', group: 'Operations', legacy: true },
  { key: 'power', path: '/PowerOutage', label: 'Power Outage', icon: 'Zap', group: 'Operations', legacy: true },
  { key: 'reports', path: '/Reports', label: 'Reports', icon: 'BarChart3', group: 'Operations', legacy: true },
  { key: 'dashboard', path: '/classic', label: 'Classic dashboard', icon: 'Gauge', group: 'Operations', legacy: true },

  { key: 'raw', path: '/RawMaterials', label: 'Raw Materials', icon: 'Package', group: 'Old store pages', legacy: true },
  { key: 'movements', path: '/StockMovements', label: 'Stock Movements', icon: 'ArrowLeftRight', group: 'Old store pages', legacy: true },
  { key: 'bin', path: '/BinBook', label: 'Bin Book', icon: 'BookOpen', group: 'Old store pages', legacy: true },

  { key: 'catalog', path: '/settings/products', label: 'Products & Tasks', icon: 'Layers', group: 'Settings' },
  { key: 'notifications', path: '/settings/notifications', label: 'Notifications', icon: 'BellRing', group: 'Settings' },
  { key: 'users', path: '/UserManagement', label: 'Users & Roles', icon: 'ShieldCheck', group: 'Settings', legacy: true },
  { key: 'import', path: '/ImportCenter', label: 'Import Center', icon: 'Upload', group: 'Settings', legacy: true },
]

// Per-role access. '*' = every page. Otherwise an explicit allow-list of keys.
const ACCESS = {
  admin: '*',
  factory_admin: '*',
  manager: '*',
  director: ['overview', 'orders', 'store', 'director', 'staff', 'teams', 'catalog'],
  supervisor: ['overview', 'orders', 'record', 'store', 'production', 'daily', 'weekly', 'staff', 'teams', 'catalog'],
  recorder: ['overview', 'record', 'orders', 'hourly', 'daily', 'staff', 'teams', 'catalog'],
  team_lead: ['overview', 'orders', 'staff', 'teams'],
  office_admin: ['overview', 'staff', 'teams', 'attendance', 'power'],
  storekeeper: ['store', 'raw', 'finished', 'movements', 'suppliers', 'power', 'bin', 'daily'],
  floor_assistant: ['daily', 'weekly', 'hourly'],
}

export function canAccess(role, key) {
  const allowed = ACCESS[role]
  if (!allowed) return false
  if (allowed === '*') return true
  return allowed.includes(key)
}

// ---- Multi-role helpers (access is the union of all assigned roles) ----
const asArray = (roles) => (Array.isArray(roles) ? roles : roles ? [roles] : [])

export function canAccessAny(roles, key) {
  return asArray(roles).some((r) => canAccess(r, key))
}

export function isFullAccess(roles) {
  return asArray(roles).some((r) => FULL_ACCESS_ROLES.includes(r))
}

export function navForRoles(roles) {
  return NAV.filter((item) => canAccessAny(roles, item.key))
}

// Preferred landing page for roles without the Overview.
const ROLE_HOME = { storekeeper: '/store' }

export function homePathForRoles(roles) {
  const preferred = asArray(roles).map((r) => ROLE_HOME[r]).find(Boolean)
  if (preferred) return preferred
  const first = navForRoles(roles)[0]
  return first ? first.path : '/'
}

// Single-role helpers kept for older callers.
export const navForRole = (role) => navForRoles([role])
export const homePathForRole = (role) => homePathForRoles([role])
