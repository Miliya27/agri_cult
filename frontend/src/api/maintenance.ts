import { apiClient } from '@/api/client'
import type {
  BreakdownResponse,
  CompleteMaintenanceRequest,
  CreateMaintenanceRequest,
  MaintenanceListParams,
  MaintenanceRecord,
  PaginatedResponse,
  ReportBreakdownRequest,
} from '@/types/api'

export async function listMaintenanceRecords(
  params?: MaintenanceListParams,
): Promise<PaginatedResponse<MaintenanceRecord>> {
  const { data } = await apiClient.get<PaginatedResponse<MaintenanceRecord>>('/maintenance', {
    params,
  })
  return data
}

export async function reportBreakdown(
  payload: ReportBreakdownRequest,
): Promise<BreakdownResponse> {
  const { data } = await apiClient.post<BreakdownResponse>('/maintenance/breakdown', {
    machine_id: payload.machine_id,
    description: payload.description,
  })
  return data
}

export async function createMaintenance(
  payload: CreateMaintenanceRequest,
): Promise<MaintenanceRecord> {
  const { data } = await apiClient.post<MaintenanceRecord>('/maintenance', {
    machine_id: payload.machine_id,
    kind: payload.kind,
    description: payload.description,
  })
  return data
}

export async function completeMaintenance(
  id: number,
  payload: CompleteMaintenanceRequest,
): Promise<MaintenanceRecord> {
  const { data } = await apiClient.patch<MaintenanceRecord>(
    `/maintenance/${id}/complete`,
    payload,
  )
  return data
}
