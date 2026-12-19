import { apiClient } from '@/api/client'
import { createMockApiError, paginate, withMock } from '@/api/mock'
import { mockFuelLogs, mockJobs } from '@/api/mock/fixtures'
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
  if (payload.photo) {
    formData.append('photo', payload.photo)
  }
  if (payload.notes !== undefined) {
    formData.append('notes', payload.notes)
  }
  return formData
}

export async function listJobs(params?: JobListParams): Promise<PaginatedResponse<Job>> {
  return withMock(
    () => {
      const filtered = params?.status
        ? mockJobs.filter((job) => job.status === params.status)
        : mockJobs
      return paginate(filtered, params)
    },
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<Job>>('/jobs', { params })
      return data
    },
  )
}

export async function getJob(id: number): Promise<Job> {
  return withMock(
    () => {
      const job = mockJobs.find((item) => item.id === id)
      if (!job) {
        throw createMockApiError(404, 'Job not found.', 'JOB_NOT_FOUND')
      }
      return job
    },
    async () => {
      const { data } = await apiClient.get<Job>(`/jobs/${id}`)
      return data
    },
  )
}

export async function startJob(id: number, payload: StartJobRequest): Promise<Job> {
  return withMock(
    () => {
      const job = mockJobs.find((item) => item.id === id)
      if (!job) {
        throw createMockApiError(404, 'Job not found.', 'JOB_NOT_FOUND')
      }
      job.status = 'in_progress'
      job.start_meter = payload.start_meter
      job.started_at = new Date().toISOString()
      return job
    },
    async () => {
      const { data } = await apiClient.post<Job>(`/jobs/${id}/start`, payload)
      return data
    },
  )
}

export async function completeJob(id: number, payload: CompleteJobPayload): Promise<Job> {
  return withMock(
    () => {
      const job = mockJobs.find((item) => item.id === id)
      if (!job) {
        throw createMockApiError(404, 'Job not found.', 'JOB_NOT_FOUND')
      }
      if (job.status !== 'in_progress') {
        throw createMockApiError(409, 'Job is not currently in progress.', 'JOB_NOT_IN_PROGRESS')
      }
      const start = Number(job.start_meter ?? '0')
      const end = Number(payload.end_meter)
      if (end < start) {
        throw createMockApiError(
          422,
          'End meter reading cannot be less than start meter reading.',
          'METER_DECREASING',
        )
      }
      job.status = 'completed'
      job.end_meter = payload.end_meter
      job.area_acres = payload.area_acres ?? job.area_acres
      job.hours_worked = (end - start).toFixed(2)
      job.completed_at = new Date().toISOString()
      if (payload.notes !== undefined) {
        job.notes = payload.notes
      }
      return job
    },
    async () => {
      const { data } = await apiClient.post<Job>(
        `/jobs/${id}/complete`,
        toCompleteJobFormData(payload),
      )
      return data
    },
  )
}

export async function confirmJob(id: number): Promise<ConfirmJobResponse> {
  return withMock(
    () => {
      const job = mockJobs.find((item) => item.id === id)
      if (!job) {
        throw createMockApiError(404, 'Job not found.', 'JOB_NOT_FOUND')
      }
      job.status = 'confirmed'
      job.farmer_confirmed_at = new Date().toISOString()
      return { ...job, invoice_id: 31 }
    },
    async () => {
      const { data } = await apiClient.post<ConfirmJobResponse>(`/jobs/${id}/confirm`)
      return data
    },
  )
}

export async function logFuel(id: number, payload: CreateFuelLogRequest): Promise<FuelLog> {
  return withMock(
    () => {
      const job = mockJobs.find((item) => item.id === id)
      if (!job) {
        throw createMockApiError(404, 'Job not found.', 'JOB_NOT_FOUND')
      }
      const entry: FuelLog = {
        id: Math.max(0, ...mockFuelLogs.map((item) => item.id)) + 1,
        machine_id: job.machine_id ?? 1,
        job_id: job.id,
        litres: payload.litres,
        cost: payload.cost ?? null,
        logged_at: new Date().toISOString(),
      }
      mockFuelLogs.push(entry)
      job.fuel_logs = [...(job.fuel_logs ?? []), entry]
      return entry
    },
    async () => {
      const { data } = await apiClient.post<FuelLog>(`/jobs/${id}/fuel`, payload)
      return data
    },
  )
}
