import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { RoleRoute } from '@/components/RoleRoute'
import { AdminLayout } from '@/components/layouts/AdminLayout'
import { FarmerLayout } from '@/components/layouts/FarmerLayout'
import { OperatorLayout } from '@/components/layouts/OperatorLayout'
import { Toaster } from '@/components/ui/sonner'
import { AuthProvider } from '@/context/AuthContext'
import { NotFound } from '@/pages/NotFound'
import { AdminAllocation } from '@/pages/admin/Allocation'
import { AdminBilling } from '@/pages/admin/Billing'
import { AdminBookings } from '@/pages/admin/Bookings'
import { AdminDashboard } from '@/pages/admin/Dashboard'
import { AdminFarmers } from '@/pages/admin/Farmers'
import { AdminJobs } from '@/pages/admin/Jobs'
import { AdminMachines } from '@/pages/admin/Machines'
import { AdminMaintenance } from '@/pages/admin/Maintenance'
import { AdminOperators } from '@/pages/admin/Operators'
import { AdminSchedule } from '@/pages/admin/Schedule'
import { AdminTools } from '@/pages/admin/Tools'
import { Login } from '@/pages/auth/Login'
import { Register } from '@/pages/auth/Register'
import { FarmerBookings } from '@/pages/farmer/Bookings'
import { FarmerDashboard } from '@/pages/farmer/Dashboard'
import { FarmerDues } from '@/pages/farmer/Dues'
import { FarmerEquipment } from '@/pages/farmer/Equipment'
import { FarmerFields } from '@/pages/farmer/Fields'
import { FarmerNewBooking } from '@/pages/farmer/NewBooking'
import { FarmerProfile } from '@/pages/farmer/Profile'
import { OperatorJobDetail } from '@/pages/operator/JobDetail'
import { OperatorJobs } from '@/pages/operator/Jobs'

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<RoleRoute allowedRoles={['farmer']} />}>
              <Route path="/farmer" element={<FarmerLayout />}>
                <Route index element={<FarmerDashboard />} />
                <Route path="fields" element={<FarmerFields />} />
                <Route path="equipment" element={<FarmerEquipment />} />
                <Route path="book" element={<FarmerNewBooking />} />
                <Route path="bookings" element={<FarmerBookings />} />
                <Route path="dues" element={<FarmerDues />} />
                <Route path="profile" element={<FarmerProfile />} />
              </Route>
            </Route>

            <Route element={<RoleRoute allowedRoles={['operator']} />}>
              <Route path="/operator" element={<OperatorLayout />}>
                <Route index element={<OperatorJobs />} />
                <Route path="jobs/:id" element={<OperatorJobDetail />} />
              </Route>
            </Route>

            <Route element={<RoleRoute allowedRoles={['admin']} />}>
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<AdminDashboard />} />
                <Route path="bookings" element={<AdminBookings />} />
                <Route path="allocation" element={<AdminAllocation />} />
                <Route path="schedule" element={<AdminSchedule />} />
                <Route path="jobs" element={<AdminJobs />} />
                <Route path="billing" element={<AdminBilling />} />
                <Route path="farmers" element={<AdminFarmers />} />
                <Route path="machines" element={<AdminMachines />} />
                <Route path="operators" element={<AdminOperators />} />
                <Route path="maintenance" element={<AdminMaintenance />} />
                <Route path="tools" element={<AdminTools />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
        <Toaster />
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
