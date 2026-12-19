import { apiClient } from '@/api/client'
import type {
  Allocation,
  AllocationConfirmRequest,
  AllocationExplainResponse,
  AllocationReleaseResponse,
  AllocationSuggestRequest,
  AllocationSuggestResponse,
  BatchSuggestRequest,
  BatchSuggestResponse,
  PaginatedResponse,
  ScheduleItem,
  ScheduleParams,
} from '@/types/api'

export async function suggestAllocation(
  payload: AllocationSuggestRequest,
): Promise<AllocationSuggestResponse> {
  const { data } = await apiClient.post<AllocationSuggestResponse>(
    '/allocation/suggest',
    payload,
  )
  return data
}

export async function confirmAllocation(
  payload: AllocationConfirmRequest,
): Promise<Allocation> {
  const { data } = await apiClient.post<Allocation>('/allocation/confirm', payload)
  return data
}

export async function suggestBatch(
  payload: BatchSuggestRequest,
): Promise<BatchSuggestResponse> {
  const { data } = await apiClient.post<BatchSuggestResponse>(
    '/allocation/suggest-batch',
    payload,
  )
  return data
}

export async function releaseAllocation(
  allocationId: number,
): Promise<AllocationReleaseResponse> {
  const { data } = await apiClient.post<AllocationReleaseResponse>(
    `/allocation/${allocationId}/release`,
  )
  return data
}

export async function explainAllocation(
  bookingId: number,
): Promise<AllocationExplainResponse> {
  const { data } = await apiClient.get<AllocationExplainResponse>(
    `/allocation/explain/${bookingId}`,
  )
  return data
}

export async function getSchedule(
  params: ScheduleParams,
): Promise<PaginatedResponse<ScheduleItem>> {
  const { data } = await apiClient.get<PaginatedResponse<ScheduleItem>>('/schedule', {
    params,
  })
  return data
}
