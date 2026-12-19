import { apiClient } from '@/api/client'
import { createMockApiError, paginate, withMock } from '@/api/mock'
import {
  fromPaise,
  mockBookings,
  mockFields,
  mockMachineTypes,
  mockVillages,
  toPaise,
} from '@/api/mock/fixtures'
import type {
  Booking,
  BookingListParams,
  CancelBookingRequest,
  CreateBookingRequest,
  CreateBookingResponse,
  PaginatedResponse,
  RejectBookingRequest,
} from '@/types/api'

export async function createBooking(
  payload: CreateBookingRequest,
): Promise<CreateBookingResponse> {
  return withMock(
    () => {
      const field = mockFields.find((item) => item.id === payload.field_id)
      if (!field) {
        throw createMockApiError(404, 'Field not found.', 'FIELD_NOT_FOUND')
      }
      const machineType = mockMachineTypes.find((item) => item.id === payload.machine_type_id)
      if (!machineType) {
        throw createMockApiError(404, 'Machine type not found.', 'MACHINE_TYPE_NOT_FOUND')
      }
      const quantity = Number(payload.estimated_quantity)
      const estimatedCost = fromPaise(Math.round(toPaise(machineType.rate) * quantity))
      const village = mockVillages.find((item) => item.id === field.village_id)
      const now = new Date().toISOString()
      const created: Booking = {
        id: Math.max(0, ...mockBookings.map((item) => item.id)) + 1,
        farmer_id: field.farmer_id,
        field_id: field.id,
        field_name: field.name,
        village_id: field.village_id,
        village_name: village?.name,
        machine_type_id: machineType.id,
        machine_type: machineType.name,
        requested_start: payload.requested_start,
        estimated_duration_minutes: Math.max(60, Math.round(quantity * 45)),
        estimated_quantity: payload.estimated_quantity,
        estimated_cost: estimatedCost,
        priority: 2,
        status: 'requested',
        notes: payload.notes ?? null,
        created_at: now,
        updated_at: now,
      }
      mockBookings.unshift(created)
      return {
        id: created.id,
        status: created.status,
        priority: created.priority,
        estimated_cost: created.estimated_cost,
        machine_type: created.machine_type,
      }
    },
    async () => {
      const { data } = await apiClient.post<CreateBookingResponse>('/bookings', payload)
      return data
    },
  )
}

export async function listBookings(
  params?: BookingListParams,
): Promise<PaginatedResponse<Booking>> {
  return withMock(
    () => {
      const filtered = mockBookings.filter((booking) => {
        if (params?.status && booking.status !== params.status) return false
        if (params?.field_id && booking.field_id !== params.field_id) return false
        if (params?.machine_type_id && booking.machine_type_id !== params.machine_type_id) {
          return false
        }
        return true
      })
      return paginate(filtered, params)
    },
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<Booking>>('/bookings', { params })
      return data
    },
  )
}

export async function getBooking(id: number): Promise<Booking> {
  return withMock(
    () => {
      const booking = mockBookings.find((item) => item.id === id)
      if (!booking) {
        throw createMockApiError(404, 'Booking not found.', 'BOOKING_NOT_FOUND')
      }
      return booking
    },
    async () => {
      const { data } = await apiClient.get<Booking>(`/bookings/${id}`)
      return data
    },
  )
}

export async function cancelBooking(
  id: number,
  payload?: CancelBookingRequest,
): Promise<Booking> {
  return withMock(
    () => {
      const booking = mockBookings.find((item) => item.id === id)
      if (!booking) {
        throw createMockApiError(404, 'Booking not found.', 'BOOKING_NOT_FOUND')
      }
      booking.status = 'cancelled'
      booking.updated_at = new Date().toISOString()
      if (payload?.reason) {
        booking.notes = payload.reason
      }
      return booking
    },
    async () => {
      const { data } = await apiClient.patch<Booking>(`/bookings/${id}/cancel`, payload ?? {})
      return data
    },
  )
}

export async function rejectBooking(
  id: number,
  payload: RejectBookingRequest,
): Promise<Booking> {
  return withMock(
    () => {
      const booking = mockBookings.find((item) => item.id === id)
      if (!booking) {
        throw createMockApiError(404, 'Booking not found.', 'BOOKING_NOT_FOUND')
      }
      booking.status = 'rejected'
      booking.rejection_reason = payload.reason
      booking.updated_at = new Date().toISOString()
      return booking
    },
    async () => {
      const { data } = await apiClient.patch<Booking>(`/bookings/${id}/reject`, payload)
      return data
    },
  )
}
