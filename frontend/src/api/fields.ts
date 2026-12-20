import { apiClient } from '@/api/client'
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
  const { data } = await apiClient.get<PaginatedResponse<Field>>('/fields', { params })
  return data
}

export async function getField(id: number): Promise<Field> {
  const { data } = await apiClient.get<Field>(`/fields/${id}`)
  return data
}

export async function createField(payload: CreateFieldRequest): Promise<Field> {
  const { data } = await apiClient.post<Field>('/fields', payload)
  return data
}

export async function updateField(
  id: number,
  payload: UpdateFieldRequest,
): Promise<Field> {
  const { data } = await apiClient.patch<Field>(`/fields/${id}`, payload)
  return data
}

export async function deleteField(id: number): Promise<void> {
  await apiClient.delete(`/fields/${id}`)
}
