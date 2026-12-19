import { apiClient } from '@/api/client'
import { createMockApiError, withMock } from '@/api/mock'
import {
  mockAllocations,
  mockAllocationSuggestion,
  mockBookings,
  mockMachines,
  mockOperators,
  mockScheduleItems,
} from '@/api/mock/fixtures'
import type {
  Allocation,
  AllocationConfirmRequest,
  AllocationSuggestRequest,
  AllocationSuggestResponse,
  PaginatedResponse,
  ScheduleItem,
  ScheduleParams,
} from '@/types/api'

export async function suggestAllocation(
  payload: AllocationSuggestRequest,
): Promise<AllocationSuggestResponse> {
  return withMock(
    () => ({
      ...mockAllocationSuggestion,
      booking_id: payload.booking_id,
    }),
    async () => {
      const { data } = await apiClient.post<AllocationSuggestResponse>(
        '/allocation/suggest',
        payload,
      )
      return data
    },
  )
}

export async function confirmAllocation(
  payload: AllocationConfirmRequest,
): Promise<Allocation> {
  return withMock(
    () => {
      const booking = mockBookings.find((item) => item.id === payload.booking_id)
      if (!booking) {
        throw createMockApiError(404, 'Booking not found.', 'BOOKING_NOT_FOUND')
      }
      const hasConflict = mockAllocations.some(
        (item) =>
          item.status === 'active' &&
          item.machine_id === payload.machine_id &&
          item.slot_start < payload.slot_end &&
          item.slot_end > payload.slot_start,
      )
      if (hasConflict) {
        throw createMockApiError(
          409,
          'Selected slot conflicts with an existing allocation.',
          'SLOT_CONFLICT',
          { alternatives: mockAllocationSuggestion.alternatives },
        )
      }
      const machine = mockMachines.find((item) => item.id === payload.machine_id)
      const operator = mockOperators.find((item) => item.id === payload.operator_id)
      const created: Allocation = {
        id: Math.max(0, ...mockAllocations.map((item) => item.id)) + 1,
        booking_id: payload.booking_id,
        machine_id: payload.machine_id,
        machine_name: machine?.name,
        operator_id: payload.operator_id,
        operator_name: operator?.name ?? null,
        slot_start: payload.slot_start,
        slot_end: payload.slot_end,
        travel_buffer_minutes: 25,
        score: 82.5,
        reason: 'Confirmed by admin from deterministic suggestion',
        status: 'active',
      }
      booking.status = 'allocated'
      booking.updated_at = new Date().toISOString()
      mockAllocations.push(created)
      mockScheduleItems.push({
        allocation_id: created.id,
        booking_id: created.booking_id,
        machine_id: created.machine_id,
        machine_name: machine?.name ?? `Machine #${created.machine_id}`,
        operator_id: created.operator_id,
        operator_name: operator?.name ?? null,
        village_name: booking.village_name,
        slot_start: created.slot_start,
        slot_end: created.slot_end,
        travel_buffer_minutes: created.travel_buffer_minutes,
        status: created.status,
        booking_status: booking.status,
      })
      return created
    },
    async () => {
      const { data } = await apiClient.post<Allocation>('/allocation/confirm', payload)
      return data
    },
  )
}

export async function getSchedule(
  params: ScheduleParams,
): Promise<PaginatedResponse<ScheduleItem>> {
  return withMock(
    () => {
      const items = mockScheduleItems.filter((item) => {
        if (item.slot_end <= params.from || item.slot_start >= params.to) return false
        if (params.machine_id && item.machine_id !== params.machine_id) return false
        if (params.operator_id && item.operator_id !== params.operator_id) return false
        return true
      })
      return { items, total: items.length }
    },
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<ScheduleItem>>('/schedule', {
        params,
      })
      return data
    },
  )
}
