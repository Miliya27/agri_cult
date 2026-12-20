import { apiClient } from '@/api/client'
import type {
  CompleteJobPayload,
  ConfirmJobResponse,
  CreateFuelLogRequest,
  FuelLog,
  Job,
  JobListParams,
  PaginatedResponse,
  StartJobRequest,
} from '@/types/api'

function toCompleteJobFormData(payload: CompleteJobPayload): FormData {
  const formData = new FormData()
  formData.append('end_meter', payload.end_meter)
  if (payload.area_acres !== undefined) {
    formData.append('area_acres', payload.area_acres)
  }
  if (payload.diesel_litres !== undefined) {
    formData.append('diesel_litres', payload.diesel_litres)
  }
  formData.append('photo', payload.photo)
  return formData
}

export async function listJobs(params?: JobListParams): Promise<PaginatedResponse<Job>> {
  const { data } = await apiClient.get<PaginatedResponse<Job>>('/jobs', { params })
  return data
}

export async function getJob(id: number): Promise<Job> {
  const { data } = await apiClient.get<Job>(`/jobs/${id}`)
  return data
}

export async function startJob(id: number, payload: StartJobRequest): Promise<Job> {
  const { data } = await apiClient.post<Job>(`/jobs/${id}/start`, payload)
  return data
}

export async function completeJob(id: number, payload: CompleteJobPayload): Promise<Job> {
  const { data } = await apiClient.post<Job>(
    `/jobs/${id}/complete`,
    toCompleteJobFormData(payload),
  )
  return data
}

export async function confirmJob(id: number): Promise<ConfirmJobResponse> {
  const { data } = await apiClient.post<ConfirmJobResponse>(`/jobs/${id}/confirm`)
  return data
}

export async function logFuel(id: number, payload: CreateFuelLogRequest): Promise<FuelLog> {
  const { data } = await apiClient.post<FuelLog>(`/jobs/${id}/fuel`, payload)
  return data
}
