import { apiClient } from '@/api/client'
import { createMockApiError, paginate, withMock } from '@/api/mock'
import {
  mockMachines,
  mockMachineTypes,
  mockOperators,
  mockVillages,
} from '@/api/mock/fixtures'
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
  return withMock(
    () => ({
      items: mockMachineTypes,
      total: mockMachineTypes.length,
    }),
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<MachineType>>('/machine-types')
      return data
    },
  )
}

export async function listMachines(
  params?: PaginationParams,
): Promise<PaginatedResponse<Machine>> {
  return withMock(
    () => paginate(mockMachines, params),
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<Machine>>('/machines', { params })
      return data
    },
  )
}

export async function getMachine(id: number): Promise<Machine> {
  return withMock(
    () => {
      const machine = mockMachines.find((item) => item.id === id)
      if (!machine) {
        throw createMockApiError(404, 'Machine not found.', 'MACHINE_NOT_FOUND')
      }
      return machine
    },
    async () => {
      const { data } = await apiClient.get<Machine>(`/machines/${id}`)
      return data
    },
  )
}

export async function createMachine(payload: CreateMachineRequest): Promise<Machine> {
  return withMock(
    () => {
      const machineType = mockMachineTypes.find((item) => item.id === payload.machine_type_id)
      const village = mockVillages.find((item) => item.id === payload.home_village_id)
      const created: Machine = {
        id: Math.max(0, ...mockMachines.map((item) => item.id)) + 1,
        machine_type_id: payload.machine_type_id,
        machine_type_name: machineType?.name,
        machine_type_code: machineType?.code,
        name: payload.name,
        registration: payload.registration ?? null,
        status: payload.status ?? 'available',
        engine_hours: payload.engine_hours ?? '0.0',
        last_service_hours: payload.last_service_hours ?? '0.0',
        home_village_id: payload.home_village_id,
        home_village_name: village?.name,
      }
      mockMachines.push(created)
      return created
    },
    async () => {
      const { data } = await apiClient.post<Machine>('/machines', payload)
      return data
    },
  )
}

export async function updateMachine(
  id: number,
  payload: UpdateMachineRequest,
): Promise<Machine> {
  return withMock(
    () => {
      const machine = mockMachines.find((item) => item.id === id)
      if (!machine) {
        throw createMockApiError(404, 'Machine not found.', 'MACHINE_NOT_FOUND')
      }
      Object.assign(machine, payload)
      if (payload.home_village_id !== undefined) {
        machine.home_village_name = mockVillages.find(
          (item) => item.id === payload.home_village_id,
        )?.name
      }
      return machine
    },
    async () => {
      const { data } = await apiClient.patch<Machine>(`/machines/${id}`, payload)
      return data
    },
  )
}

export async function listOperators(
  params?: PaginationParams,
): Promise<PaginatedResponse<Operator>> {
  return withMock(
    () => paginate(mockOperators, params),
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<Operator>>('/operators', { params })
      return data
    },
  )
}

export async function createOperator(payload: CreateOperatorRequest): Promise<Operator> {
  return withMock(
    () => {
      const village = mockVillages.find((item) => item.id === payload.home_village_id)
      const created: Operator = {
        id: Math.max(0, ...mockOperators.map((item) => item.id)) + 1,
        user_id: Math.max(200, ...mockOperators.map((item) => item.user_id)) + 1,
        name: payload.name,
        phone: payload.phone,
        home_village_id: payload.home_village_id,
        home_village_name: village?.name,
        skills: payload.skills,
        daily_wage: payload.daily_wage,
        is_available: payload.is_available ?? true,
      }
      mockOperators.push(created)
      return created
    },
    async () => {
      const { data } = await apiClient.post<Operator>('/operators', payload)
      return data
    },
  )
}

export async function updateOperator(
  id: number,
  payload: UpdateOperatorRequest,
): Promise<Operator> {
  return withMock(
    () => {
      const operator = mockOperators.find((item) => item.id === id)
      if (!operator) {
        throw createMockApiError(404, 'Operator not found.', 'OPERATOR_NOT_FOUND')
      }
      Object.assign(operator, payload)
      if (payload.home_village_id !== undefined) {
        operator.home_village_name = mockVillages.find(
          (item) => item.id === payload.home_village_id,
        )?.name
      }
      return operator
    },
    async () => {
      const { data } = await apiClient.patch<Operator>(`/operators/${id}`, payload)
      return data
    },
  )
}
