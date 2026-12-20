import { apiClient } from '@/api/client'
import type {
  PaginatedResponse,
  Payment,
  PaymentListParams,
  RecordPaymentRequest,
  RecordPaymentResponse,
} from '@/types/api'

export async function recordPayment(
  invoiceId: number,
  payload: RecordPaymentRequest,
): Promise<RecordPaymentResponse> {
  const { data } = await apiClient.post<RecordPaymentResponse>(
    `/invoices/${invoiceId}/payments`,
    payload,
  )
  return data
}

export async function listPayments(
  params?: PaymentListParams,
): Promise<PaginatedResponse<Payment>> {
  const { data } = await apiClient.get<PaginatedResponse<Payment>>('/payments', { params })
  return data
}
