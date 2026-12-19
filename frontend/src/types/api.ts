export type UserRole = 'farmer' | 'operator' | 'admin'

export interface ApiErrorResponse {
  detail: string
  code?: string
}

export interface PaginatedResponse<T> {
  items: T[]
  total: number
}

export interface AuthUser {
  id: number
  name: string
  role: UserRole
  farmer_id?: number
  operator_id?: number
}
