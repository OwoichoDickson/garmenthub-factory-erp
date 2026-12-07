// The older pages (Attendance, Hourly Tracker, dashboards) were written for the
// legacy `workers` table. Staff now live in `staff`; this adapter gives those
// pages the same shape so they work on the new data.
import { useMemo } from 'react'
import { useCollection } from './useCollection'
import { deptLabel } from '../lib/people'

const STATUS = { active: 'active', on_leave: 'on_leave', inactive: 'terminated' }

export function useStaffAsWorkers() {
  const col = useCollection('staff', { order: 'full_name', ascending: true, readFrom: 'staff_directory' })
  const rows = useMemo(() => col.rows.map((s) => ({
    id: s.id,
    name: s.full_name,
    employee_id: s.staff_code,
    department: s.department ? deptLabel(s.department) : null,
    position: s.position,
    phone: s.phone,
    status: STATUS[s.status] || 'active',
  })), [col.rows])
  return { ...col, rows }
}
