import { apiClient } from '@/api/client'
import { createMockApiError, paginate, withMock } from '@/api/mock'
import { fromPaise, mockInvoices, mockPayments, toPaise } from '@/api/mock/fixtures'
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
  return withMock(
    () => {
      const invoice = mockInvoices.find((item) => item.id === invoiceId)
      if (!invoice) {
        throw createMockApiError(404, 'Invoice not found.', 'INVOICE_NOT_FOUND')
      }
      const amountPaise = toPaise(payload.amount)
      const balancePaise = toPaise(invoice.balance)
      if (amountPaise <= 0) {
        throw createMockApiError(422, 'Payment amount must be greater than zero.', 'INVALID_AMOUNT')
      }
      if (amountPaise > balancePaise) {
        throw createMockApiError(
          409,
          'Payment amount exceeds the outstanding invoice balance.',
          'OVERPAYMENT',
        )
      }

      const payment: Payment = {
        id: Math.max(0, ...mockPayments.map((item) => item.id)) + 1,
        invoice_id: invoice.id,
        amount: fromPaise(amountPaise),
        method: payload.method,
        reference: payload.reference ?? null,
        paid_at: new Date().toISOString(),
        recorded_by: 1,
        recorded_by_name: 'Asha Sharma',
      }
      mockPayments.push(payment)

      const newPaidPaise = toPaise(invoice.paid) + amountPaise
      const newBalancePaise = toPaise(invoice.total) - newPaidPaise
      invoice.paid = fromPaise(newPaidPaise)
      invoice.balance = fromPaise(newBalancePaise)
      invoice.status = newBalancePaise === 0 ? 'paid' : 'partial'
      invoice.payments = [...(invoice.payments ?? []), payment]

      return {
        payment_id: payment.id,
        invoice_id: invoice.id,
        total: invoice.total,
        paid: invoice.paid,
        balance: invoice.balance,
        invoice_status: invoice.status,
      }
    },
    async () => {
      const { data } = await apiClient.post<RecordPaymentResponse>(
        `/invoices/${invoiceId}/payments`,
        payload,
      )
      return data
    },
  )
}

export async function listPayments(
  params?: PaymentListParams,
): Promise<PaginatedResponse<Payment>> {
  return withMock(
    () => {
      const filtered = mockPayments.filter((payment) => {
        if (params?.invoice_id && payment.invoice_id !== params.invoice_id) return false
        if (params?.farmer_id) {
          const invoice = mockInvoices.find((item) => item.id === payment.invoice_id)
          if (!invoice || invoice.farmer_id !== params.farmer_id) return false
        }
        return true
      })
      return paginate(filtered, params)
    },
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<Payment>>('/payments', { params })
      return data
    },
  )
}
