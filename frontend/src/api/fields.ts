import { apiClient, TOKEN_STORAGE_KEY } from '@/api/client'
import { createMockApiError, paginate, withMock } from '@/api/mock'
import { mockAuthUsers, mockFields } from '@/api/mock/fixtures'
import type {
  CreateFieldRequest,
  Field,
  PaginatedResponse,
  PaginationParams,
  UpdateFieldRequest,
} from '@/types/api'

export async function listFields(
  params?: PaginationParams,
): Promise<PaginatedResponse<Field>> {
  return withMock(
    () => paginate(mockFields, params),
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<Field>>('/fields', { params })
      return data
    },
  )
}

export async function getField(id: number): Promise<Field> {
  return withMock(
    () => {
      const field = mockFields.find((item) => item.id === id)
      if (!field) {
        throw createMockApiError(404, 'Field not found.', 'FIELD_NOT_FOUND')
      }
      return field
    },
    async () => {
      const { data } = await apiClient.get<Field>(`/fields/${id}`)
      return data
    },
  )
}

export async function createField(payload: CreateFieldRequest): Promise<Field> {
  return withMock(
    () => {
      const token = localStorage.getItem(TOKEN_STORAGE_KEY) ?? ''
      const currentUser = Object.values(mockAuthUsers).find(
        (user) => token === `mock-token-${user.role}-${user.id}`,
      )
      const created: Field = {
        id: Math.max(0, ...mockFields.map((item) => item.id)) + 1,
        farmer_id: currentUser?.farmer_id ?? 1,
        village_id: payload.village_id,
        name: payload.name,
        area_acres: payload.area_acres,
        crop_type: payload.crop_type ?? null,
        latitude: payload.latitude ?? null,
        longitude: payload.longitude ?? null,
      }
      mockFields.push(created)
      return created
    },
    async () => {
      const { data } = await apiClient.post<Field>('/fields', payload)
      return data
    },
  )
}

export async function updateField(
  id: number,
  payload: UpdateFieldRequest,
): Promise<Field> {
  return withMock(
    () => {
      const field = mockFields.find((item) => item.id === id)
      if (!field) {
        throw createMockApiError(404, 'Field not found.', 'FIELD_NOT_FOUND')
      }
      Object.assign(field, payload)
      return field
    },
    async () => {
      const { data } = await apiClient.patch<Field>(`/fields/${id}`, payload)
      return data
    },
  )
}

export async function deleteField(id: number): Promise<void> {
  return withMock(
    () => {
      const index = mockFields.findIndex((item) => item.id === id)
      if (index === -1) {
        throw createMockApiError(404, 'Field not found.', 'FIELD_NOT_FOUND')
      }
      mockFields.splice(index, 1)
    },
    async () => {
      await apiClient.delete(`/fields/${id}`)
    },
  )
}
