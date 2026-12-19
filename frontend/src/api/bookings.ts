import { apiClient } from '@/api/client'
import type {
  Booking,
  BookingListParams,
  CreateBookingRequest,
  CreateBookingResponse,
  PaginatedResponse,
  RejectBookingRequest,
} from '@/types/api'

export async function createBooking(
  payload: CreateBookingRequest,
): Promise<CreateBookingResponse> {
  const { data } = await apiClient.post<CreateBookingResponse>('/bookings', payload)
  return data
}

export async function listBookings(
  params?: BookingListParams,
): Promise<PaginatedResponse<Booking>> {
  const { data } = await apiClient.get<PaginatedResponse<Booking>>('/bookings', { params })
  return data
}

export async function getBooking(id: number): Promise<Booking> {
  const { data } = await apiClient.get<Booking>(`/bookings/${id}`)
  return data
}

export async function cancelBooking(id: number): Promise<Booking> {
  const { data } = await apiClient.patch<Booking>(`/bookings/${id}/cancel`)
  return data
}

export async function rejectBooking(
  id: number,
  payload: RejectBookingRequest,
): Promise<Booking> {
  const { data } = await apiClient.patch<Booking>(`/bookings/${id}/reject`, payload)
  return data
}
