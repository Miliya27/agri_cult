import { apiClient } from '@/api/client'
import type {
  Invoice,
  InvoiceListParams,
  IssueToolRentalRequest,
  PaginatedResponse,
  ReturnToolRentalRequest,
  ToolRental,
  ToolRentalListParams,
} from '@/types/api'

export async function listInvoices(
  params?: InvoiceListParams,
): Promise<PaginatedResponse<Invoice>> {
  const { data } = await apiClient.get<PaginatedResponse<Invoice>>('/invoices', { params })
  return data
}

export async function getInvoice(id: number): Promise<Invoice> {
  const { data } = await apiClient.get<Invoice>(`/invoices/${id}`)
  return data
}

export async function listToolRentals(
  params?: ToolRentalListParams,
): Promise<PaginatedResponse<ToolRental>> {
  const { data } = await apiClient.get<PaginatedResponse<ToolRental>>('/tool-rentals', {
    params,
  })
  return data
}

export async function issueToolRental(payload: IssueToolRentalRequest): Promise<ToolRental> {
  const { data } = await apiClient.post<ToolRental>('/tool-rentals', payload)
  return data
}

export async function returnToolRental(
  id: number,
  payload: ReturnToolRentalRequest,
): Promise<ToolRental> {
  const { data } = await apiClient.post<ToolRental>(`/tool-rentals/${id}/return`, payload)
  return data
}
