import { apiClient } from '@/api/client'
import type {
  CreateMachineRequest,
  CreateOperatorRequest,
  Machine,
  MachineType,
  Operator,
  PaginatedResponse,
  PaginationParams,
  UpdateMachineRequest,
  UpdateOperatorRequest,
} from '@/types/api'

export async function listMachineTypes(): Promise<PaginatedResponse<MachineType>> {
  const { data } = await apiClient.get<PaginatedResponse<MachineType>>('/machine-types')
  return data
}

export async function listMachines(
  params?: PaginationParams,
): Promise<PaginatedResponse<Machine>> {
  const { data } = await apiClient.get<PaginatedResponse<Machine>>('/machines', { params })
  return data
}

export async function getMachine(id: number): Promise<Machine> {
  const { data } = await apiClient.get<Machine>(`/machines/${id}`)
  return data
}

export async function createMachine(payload: CreateMachineRequest): Promise<Machine> {
  const { data } = await apiClient.post<Machine>('/machines', payload)
  return data
}

export async function updateMachine(
  id: number,
  payload: UpdateMachineRequest,
): Promise<Machine> {
  const { data } = await apiClient.patch<Machine>(`/machines/${id}`, payload)
  return data
}

export async function listOperators(
  params?: PaginationParams,
): Promise<PaginatedResponse<Operator>> {
  const { data } = await apiClient.get<PaginatedResponse<Operator>>('/operators', { params })
  return data
}

export async function createOperator(payload: CreateOperatorRequest): Promise<Operator> {
  const { data } = await apiClient.post<Operator>('/operators', payload)
  return data
}

export async function updateOperator(
  id: number,
  payload: UpdateOperatorRequest,
): Promise<Operator> {
  const { data } = await apiClient.patch<Operator>(`/operators/${id}`, payload)
  return data
}
