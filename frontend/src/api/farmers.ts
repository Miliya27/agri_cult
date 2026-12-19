import { apiClient } from '@/api/client'
import { createMockApiError, paginate, withMock } from '@/api/mock'
import { mockFarmers, mockGroupRates, mockVillages } from '@/api/mock/fixtures'
import type {
  CreateFarmerRequest,
  Farmer,
  PaginatedResponse,
  PaginationParams,
  UpdateFarmerRequest,
} from '@/types/api'

export async function listFarmers(
  params?: PaginationParams,
): Promise<PaginatedResponse<Farmer>> {
  return withMock(
    () => paginate(mockFarmers, params),
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<Farmer>>('/farmers', { params })
      return data
    },
  )
}

export async function getFarmer(id: number): Promise<Farmer> {
  return withMock(
    () => {
      const farmer = mockFarmers.find((item) => item.id === id)
      if (!farmer) {
        throw createMockApiError(404, 'Farmer not found.', 'FARMER_NOT_FOUND')
      }
      return farmer
    },
    async () => {
      const { data } = await apiClient.get<Farmer>(`/farmers/${id}`)
      return data
    },
  )
}

export async function createFarmer(payload: CreateFarmerRequest): Promise<Farmer> {
  return withMock(
    () => {
      if (mockFarmers.some((item) => item.phone === payload.phone)) {
        throw createMockApiError(409, 'Phone number is already registered.', 'PHONE_EXISTS')
      }
      const village = mockVillages.find((item) => item.id === payload.village_id)
      const groupRate = mockGroupRates.find((item) => item.id === payload.group_rate_id)
      const created: Farmer = {
        id: Math.max(0, ...mockFarmers.map((item) => item.id)) + 1,
        user_id: Math.max(100, ...mockFarmers.map((item) => item.user_id)) + 1,
        name: payload.name,
        phone: payload.phone,
        village_id: payload.village_id,
        village_name: village?.name,
        group_rate_id: payload.group_rate_id ?? null,
        group_rate_name: groupRate?.name ?? null,
        address_note: payload.address_note ?? null,
        created_at: new Date().toISOString(),
      }
      mockFarmers.push(created)
      return created
    },
    async () => {
      const { data } = await apiClient.post<Farmer>('/farmers', payload)
      return data
    },
  )
}

export async function updateFarmer(
  id: number,
  payload: UpdateFarmerRequest,
): Promise<Farmer> {
  return withMock(
    () => {
      const farmer = mockFarmers.find((item) => item.id === id)
      if (!farmer) {
        throw createMockApiError(404, 'Farmer not found.', 'FARMER_NOT_FOUND')
      }
      Object.assign(farmer, payload)
      if (payload.village_id !== undefined) {
        farmer.village_name = mockVillages.find((item) => item.id === payload.village_id)?.name
      }
      if (payload.group_rate_id !== undefined) {
        farmer.group_rate_name =
          mockGroupRates.find((item) => item.id === payload.group_rate_id)?.name ?? null
      }
      return farmer
    },
    async () => {
      const { data } = await apiClient.patch<Farmer>(`/farmers/${id}`, payload)
      return data
    },
  )
}
