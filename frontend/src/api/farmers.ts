import { apiClient } from '@/api/client'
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
  const { data } = await apiClient.get<PaginatedResponse<Farmer>>('/farmers', { params })
  return data
}

export async function getFarmer(id: number): Promise<Farmer> {
  const { data } = await apiClient.get<Farmer>(`/farmers/${id}`)
  return data
}

export async function createFarmer(payload: CreateFarmerRequest): Promise<Farmer> {
  const { data } = await apiClient.post<Farmer>('/farmers', payload)
  return data
}

export async function updateFarmer(
  id: number,
  payload: UpdateFarmerRequest,
): Promise<Farmer> {
  const { data } = await apiClient.patch<Farmer>(`/farmers/${id}`, payload)
  return data
}
