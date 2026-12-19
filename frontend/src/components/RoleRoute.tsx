import type { ReactNode } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { getRoleHomePath } from '@/lib/routes'
import type { UserRole } from '@/types/api'

interface RoleRouteProps {
  allowedRoles: UserRole[]
  children?: ReactNode
}

export function RoleRoute({ allowedRoles, children }: RoleRouteProps) {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return null
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={getRoleHomePath(user.role)} replace />
  }

  return children ? <>{children}</> : <Outlet />
}
