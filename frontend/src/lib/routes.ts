import type { UserRole } from '@/types/api'

const ROLE_HOME_PATHS: Record<UserRole, string> = {
  farmer: '/farmer',
  operator: '/operator',
  admin: '/admin',
}

export function getRoleHomePath(role: UserRole): string {
  return ROLE_HOME_PATHS[role]
}
