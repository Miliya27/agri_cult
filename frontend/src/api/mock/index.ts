import { AxiosError, AxiosHeaders } from 'axios'
import type { PaginatedResponse, PaginationParams } from '@/types/api'

const MOCK_DELAY_MS = 120

export function isMockEnabled(): boolean {
  return import.meta.env.VITE_USE_MOCK === 'true'
}

/**
 * Single switch used by every API module to return mock fixtures only when
 * VITE_USE_MOCK === 'true'. Delete src/api/mock/ and unwrap calls in Stage C.
 */
export async function withMock<T>(
  mockFn: () => T | Promise<T>,
  realFn: () => Promise<T>,
): Promise<T> {
  if (!isMockEnabled()) {
    return realFn()
  }
  await new Promise((resolve) => window.setTimeout(resolve, MOCK_DELAY_MS))
  const result = await mockFn()
  return structuredClone(result)
}

export function paginate<T>(
  items: T[],
  params?: PaginationParams,
): PaginatedResponse<T> {
  const offset = params?.offset ?? 0
  const limit = params?.limit ?? 20
  return {
    items: items.slice(offset, offset + limit),
    total: items.length,
  }
}

export function createMockApiError(
  status: number,
  detail: string,
  code: string,
  extra?: Record<string, unknown>,
): AxiosError {
  const headers = new AxiosHeaders()
  return new AxiosError(
    detail,
    status >= 400 && status < 500 ? 'ERR_BAD_REQUEST' : 'ERR_BAD_RESPONSE',
    undefined,
    undefined,
    {
      data: { detail, code, ...extra },
      status,
      statusText: String(status),
      headers,
      config: { headers },
    },
  )
}
