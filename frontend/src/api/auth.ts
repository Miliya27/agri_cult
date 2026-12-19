import { apiClient } from '@/api/client'
import { createMockApiError, withMock } from '@/api/mock'
import { mockAuthUsers, mockFarmers, mockVillages } from '@/api/mock/fixtures'
import type {
  LoginRequest,
  LoginResponse,
  MeResponse,
  PaginatedResponse,
  RegisterRequest,
  RegisterResponse,
  Village,
} from '@/types/api'

export async function register(payload: RegisterRequest): Promise<RegisterResponse> {
  return withMock(
    () => {
      if (mockFarmers.some((farmer) => farmer.phone === payload.phone)) {
        throw createMockApiError(409, 'Phone number is already registered.', 'PHONE_EXISTS')
      }
      const id = mockFarmers.length + 100
      return {
        id,
        name: payload.name,
        phone: payload.phone,
        role: 'farmer',
      }
    },
    async () => {
      const { data } = await apiClient.post<RegisterResponse>('/auth/register', payload)
      return data
    },
  )
}

export async function login(payload: LoginRequest): Promise<LoginResponse> {
  return withMock(
    () => {
      const user = mockAuthUsers[payload.phone]
      if (!user || !payload.password) {
        throw createMockApiError(401, 'Invalid phone or password.', 'INVALID_CREDENTIALS')
      }
      return {
        access_token: `mock-token-${user.role}-${user.id}`,
        token_type: 'bearer',
        user,
      }
    },
    async () => {
      const { data } = await apiClient.post<LoginResponse>('/auth/login', payload)
      return data
    },
  )
}

export async function getMe(): Promise<MeResponse> {
  return withMock(
    () => {
      const token = localStorage.getItem('dharti_token') ?? ''
      const matched = Object.values(mockAuthUsers).find(
        (user) => token === `mock-token-${user.role}-${user.id}`,
      )
      return matched ?? mockAuthUsers['9876543210']
    },
    async () => {
      const { data } = await apiClient.get<MeResponse>('/auth/me')
      return data
    },
  )
}

export async function listVillages(): Promise<PaginatedResponse<Village>> {
  return withMock(
    () => ({
      items: mockVillages,
      total: mockVillages.length,
    }),
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<Village>>('/villages')
      return data
    },
  )
}
