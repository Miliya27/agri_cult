import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { RoleRoute } from '@/components/RoleRoute'
import type { AuthUser } from '@/types/api'

const mockAuth = {
  user: null as AuthUser | null,
  isAuthenticated: false,
  isLoading: false,
}

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => mockAuth,
}))

function renderRouter(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/login" element={<div>Login Page</div>} />
        <Route element={<ProtectedRoute />}>
          <Route element={<RoleRoute allowedRoles={['farmer']} />}>
            <Route path="/farmer" element={<div>Farmer Home</div>} />
          </Route>
          <Route element={<RoleRoute allowedRoles={['admin']} />}>
            <Route path="/admin" element={<div>Admin Dashboard</div>} />
          </Route>
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProtectedRoute and RoleRoute', () => {
  it('redirects unauthenticated users to /login', () => {
    mockAuth.user = null
    mockAuth.isAuthenticated = false
    mockAuth.isLoading = false

    renderRouter('/admin')
    expect(screen.getByText('Login Page')).toBeInTheDocument()
  })

  it('redirects authenticated users with wrong role to their own home path', () => {
    mockAuth.user = { id: 1, name: 'Ramesh', role: 'farmer', farmer_id: 28 }
    mockAuth.isAuthenticated = true
    mockAuth.isLoading = false

    renderRouter('/admin')
    expect(screen.getByText('Farmer Home')).toBeInTheDocument()
  })

  it('renders protected route when role is allowed', () => {
    mockAuth.user = { id: 39, name: 'Admin', role: 'admin' }
    mockAuth.isAuthenticated = true
    mockAuth.isLoading = false

    renderRouter('/admin')
    expect(screen.getByText('Admin Dashboard')).toBeInTheDocument()
  })
})
