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

const mockRegisteredPasswords = new Map<string, string>()

export async function register(payload: RegisterRequest): Promise<RegisterResponse> {
  return withMock(
    () => {
      if (
        mockFarmers.some((farmer) => farmer.phone === payload.phone) ||
        payload.phone in mockAuthUsers
      ) {
        throw createMockApiError(409, 'Phone number is already registered.', 'PHONE_EXISTS')
      }
      const userId = Math.max(100, ...Object.values(mockAuthUsers).map((user) => user.id)) + 1
      const farmerId = Math.max(0, ...mockFarmers.map((farmer) => farmer.id)) + 1
      const village = mockVillages.find((item) => item.id === payload.village_id)

      mockFarmers.push({
        id: farmerId,
        user_id: userId,
        name: payload.name,
        phone: payload.phone,
        village_id: payload.village_id,
        village_name: village?.name,
        group_rate_id: null,
        group_rate_name: null,
        address_note: null,
        created_at: new Date().toISOString(),
      })

      mockAuthUsers[payload.phone] = {
        id: userId,
        name: payload.name,
        role: 'farmer',
        phone: payload.phone,
        farmer_id: farmerId,
      }
      mockRegisteredPasswords.set(payload.phone, payload.password)

      return {
        id: userId,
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
      const expectedPassword = mockRegisteredPasswords.get(payload.phone)
      if (!user || !payload.password || (expectedPassword !== undefined && expectedPassword !== payload.password)) {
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
