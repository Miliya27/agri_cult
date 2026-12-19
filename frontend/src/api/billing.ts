import { apiClient } from '@/api/client'
import { createMockApiError, paginate, withMock } from '@/api/mock'
import {
  fromPaise,
  mockFarmers,
  mockInvoices,
  mockMachines,
  mockToolRentals,
  toPaise,
} from '@/api/mock/fixtures'
import type {
  Invoice,
  InvoiceListParams,
  IssueToolRentalRequest,
  PaginatedResponse,
  ReturnToolRentalRequest,
  ToolRental,
} from '@/types/api'

const DAILY_LATE_FEE_PAISE = 30000

export async function listInvoices(
  params?: InvoiceListParams,
): Promise<PaginatedResponse<Invoice>> {
  return withMock(
    () => {
      const filtered = mockInvoices.filter((invoice) => {
        if (params?.status && invoice.status !== params.status) return false
        if (params?.farmer_id && invoice.farmer_id !== params.farmer_id) return false
        return true
      })
      return paginate(filtered, params)
    },
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<Invoice>>('/invoices', { params })
      return data
    },
  )
}

export async function getInvoice(id: number): Promise<Invoice> {
  return withMock(
    () => {
      const invoice = mockInvoices.find((item) => item.id === id)
      if (!invoice) {
        throw createMockApiError(404, 'Invoice not found.', 'INVOICE_NOT_FOUND')
      }
      return invoice
    },
    async () => {
      const { data } = await apiClient.get<Invoice>(`/invoices/${id}`)
      return data
    },
  )
}

export async function listToolRentals(
  params?: { limit?: number; offset?: number },
): Promise<PaginatedResponse<ToolRental>> {
  return withMock(
    () => paginate(mockToolRentals, params),
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<ToolRental>>('/tool-rentals', {
        params,
      })
      return data
    },
  )
}

export async function issueToolRental(payload: IssueToolRentalRequest): Promise<ToolRental> {
  return withMock(
    () => {
      const farmer = mockFarmers.find((item) => item.id === payload.farmer_id)
      const machine = mockMachines.find((item) => item.id === payload.machine_id)
      const rental: ToolRental = {
        id: Math.max(0, ...mockToolRentals.map((item) => item.id)) + 1,
        farmer_id: payload.farmer_id,
        farmer_name: farmer?.name,
        machine_id: payload.machine_id,
        machine_name: machine?.name,
        issued_at: new Date().toISOString(),
        due_at: payload.due_at,
        returned_at: null,
        deposit_paid: payload.deposit_paid ?? '1000.00',
        condition_on_return: null,
        damage_charge: '0.00',
        late_fee: '0.00',
        refund_amount: null,
      }
      mockToolRentals.push(rental)
      return rental
    },
    async () => {
      const { data } = await apiClient.post<ToolRental>('/tool-rentals', payload)
      return data
    },
  )
}

export async function returnToolRental(
  id: number,
  payload: ReturnToolRentalRequest,
): Promise<ToolRental> {
  return withMock(
    () => {
      const rental = mockToolRentals.find((item) => item.id === id)
      if (!rental) {
        throw createMockApiError(404, 'Tool rental not found.', 'TOOL_RENTAL_NOT_FOUND')
      }
      const returnedAt = payload.returned_at ?? new Date().toISOString()
      const msLate = Math.max(0, Date.parse(returnedAt) - Date.parse(rental.due_at))
      const daysLate = Math.ceil(msLate / (1000 * 60 * 60 * 24))
      const lateFeePaise = daysLate * DAILY_LATE_FEE_PAISE
      const damagePaise = toPaise(payload.damage_charge ?? '0.00')
      const refundPaise = Math.max(0, toPaise(rental.deposit_paid) - damagePaise - lateFeePaise)

      rental.returned_at = returnedAt
      rental.condition_on_return = payload.condition_on_return
      rental.damage_charge = fromPaise(damagePaise)
      rental.late_fee = fromPaise(lateFeePaise)
      rental.refund_amount = fromPaise(refundPaise)
      return rental
    },
    async () => {
      const { data } = await apiClient.post<ToolRental>(`/tool-rentals/${id}/return`, payload)
      return data
    },
  )
}
