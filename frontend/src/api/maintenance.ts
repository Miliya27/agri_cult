import { apiClient } from '@/api/client'
import { createMockApiError, paginate, withMock } from '@/api/mock'
import { mockMachines, mockMaintenanceRecords } from '@/api/mock/fixtures'
import type {
  CreateMaintenanceRequest,
  MaintenanceRecord,
  PaginatedResponse,
  PaginationParams,
  ReportBreakdownRequest,
  UpdateMaintenanceRequest,
} from '@/types/api'

export async function listMaintenanceRecords(
  params?: PaginationParams,
): Promise<PaginatedResponse<MaintenanceRecord>> {
  return withMock(
    () => paginate(mockMaintenanceRecords, params),
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<MaintenanceRecord>>('/maintenance', {
        params,
      })
      return data
    },
  )
}

export async function reportBreakdown(
  payload: ReportBreakdownRequest,
): Promise<MaintenanceRecord> {
  return withMock(
    () => {
      const machine = mockMachines.find((item) => item.id === payload.machine_id)
      if (!machine) {
        throw createMockApiError(404, 'Machine not found.', 'MACHINE_NOT_FOUND')
      }
      const record: MaintenanceRecord = {
        id: Math.max(0, ...mockMaintenanceRecords.map((item) => item.id)) + 1,
        machine_id: payload.machine_id,
        machine_name: machine.name,
        kind: 'breakdown',
        status: 'open',
        description: payload.description,
        reported_by: 21,
        reported_by_name: 'Mohan Verma',
        started_at: new Date().toISOString(),
        ended_at: null,
        engine_hours_at: payload.engine_hours_at ?? machine.engine_hours,
        parts_used: null,
        cost: null,
      }
      machine.status = 'broken'
      mockMaintenanceRecords.push(record)
      return record
    },
    async () => {
      const { data } = await apiClient.post<MaintenanceRecord>(
        '/maintenance/breakdown',
        payload,
      )
      return data
    },
  )
}

export async function createMaintenance(
  payload: CreateMaintenanceRequest,
): Promise<MaintenanceRecord> {
  return withMock(
    () => {
      const machine = mockMachines.find((item) => item.id === payload.machine_id)
      if (!machine) {
        throw createMockApiError(404, 'Machine not found.', 'MACHINE_NOT_FOUND')
      }
      const record: MaintenanceRecord = {
        id: Math.max(0, ...mockMaintenanceRecords.map((item) => item.id)) + 1,
        machine_id: payload.machine_id,
        machine_name: machine.name,
        kind: payload.kind,
        status: 'open',
        description: payload.description,
        reported_by: 1,
        reported_by_name: 'Asha Sharma',
        started_at: new Date().toISOString(),
        ended_at: null,
        engine_hours_at: payload.engine_hours_at ?? machine.engine_hours,
        parts_used: payload.parts_used ?? null,
        cost: payload.cost ?? null,
      }
      machine.status = payload.kind === 'breakdown' ? 'broken' : 'maintenance'
      mockMaintenanceRecords.push(record)
      return record
    },
    async () => {
      const { data } = await apiClient.post<MaintenanceRecord>('/maintenance', payload)
      return data
    },
  )
}

export async function updateMaintenance(
  id: number,
  payload: UpdateMaintenanceRequest,
): Promise<MaintenanceRecord> {
  return withMock(
    () => {
      const record = mockMaintenanceRecords.find((item) => item.id === id)
      if (!record) {
        throw createMockApiError(404, 'Maintenance record not found.', 'MAINTENANCE_NOT_FOUND')
      }
      Object.assign(record, payload)
      if (payload.status === 'done') {
        record.ended_at = payload.ended_at ?? new Date().toISOString()
        const machine = mockMachines.find((item) => item.id === record.machine_id)
        if (machine) {
          machine.status = 'available'
        }
      }
      return record
    },
    async () => {
      const { data } = await apiClient.patch<MaintenanceRecord>(`/maintenance/${id}`, payload)
      return data
    },
  )
}
