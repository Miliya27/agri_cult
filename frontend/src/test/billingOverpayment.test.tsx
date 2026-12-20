import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api/client'
import { AdminBilling } from '@/pages/admin/Billing'

vi.mock('@/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/api/client')>('@/api/client')
  return {
    ...actual,
    apiClient: {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    },
  }
})

const mockedGet = vi.mocked(apiClient.get)
const mockedPost = vi.mocked(apiClient.post)

describe('AdminBilling payment dialog overpayment error', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedGet.mockImplementation((url: string) => {
      if (url === '/invoices') {
        return Promise.resolve({
          data: {
            items: [
              {
                id: 5,
                booking_id: 10,
                tool_rental_id: null,
                farmer_id: 28,
                quantity: '4.00',
                unit: 'hour',
                rate: '1000.00',
                subtotal: '4000.00',
                discount: '200.00',
                extra_charges: '0.00',
                total: '3800.00',
                paid: '2000.00',
                balance: '1800.00',
                status: 'partial',
                issued_at: '2026-12-19T10:00:00Z',
              },
            ],
            total: 1,
          },
        })
      }
      if (url === '/farmers') {
        return Promise.resolve({
          data: {
            items: [
              {
                id: 28,
                user_id: 50,
                name: 'Ramesh Patel',
                phone: '9200000001',
                village_id: 39,
                group_rate_id: null,
                address_note: null,
                created_at: '2026-12-01T00:00:00Z',
              },
            ],
            total: 1,
          },
        })
      }
      if (url === '/invoices/5') {
        return Promise.resolve({
          data: {
            id: 5,
            booking_id: 10,
            tool_rental_id: null,
            farmer_id: 28,
            quantity: '4.00',
            unit: 'hour',
            rate: '1000.00',
            subtotal: '4000.00',
            discount: '200.00',
            extra_charges: '0.00',
            total: '3800.00',
            paid: '2000.00',
            balance: '1800.00',
            status: 'partial',
            issued_at: '2026-12-19T10:00:00Z',
            payments: [],
          },
        })
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`))
    })
  })

  it('displays backend 409 OVERPAYMENT detail message in the payment dialog', async () => {
    const headers = new AxiosHeaders()
    const detail = 'Payment amount 5000.00 exceeds outstanding balance 1800.00'
    mockedPost.mockRejectedValueOnce(
      new AxiosError('Conflict', 'ERR_BAD_REQUEST', undefined, undefined, {
        data: { detail, code: 'OVERPAYMENT' },
        status: 409,
        statusText: 'Conflict',
        headers,
        config: { headers },
      }),
    )

    const user = userEvent.setup()
    render(<AdminBilling />)

    expect(await screen.findByText('Ramesh Patel')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /view/i }))
    await user.click(await screen.findByRole('button', { name: /record payment/i }))

    const amountInput = await screen.findByLabelText(/amount/i)
    await user.clear(amountInput)
    await user.type(amountInput, '5000')

    const submitButtons = screen.getAllByRole('button', { name: /record payment/i })
    await user.click(submitButtons[submitButtons.length - 1])

    await waitFor(() => {
      expect(screen.getByText(detail)).toBeInTheDocument()
    })
  })
})
