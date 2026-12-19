import axios, { type AxiosError } from 'axios'
import type { AllocationAlternative, AnyApiErrorResponse } from '@/types/api'

export const TOKEN_STORAGE_KEY = 'dharti_token'

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  // Let the browser set the multipart boundary when uploading FormData.
  if (config.data instanceof FormData) {
    delete config.headers['Content-Type']
  }
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<AnyApiErrorResponse>) => {
    if (error.response?.status === 401) {
      const hadAuthHeader = Boolean(error.config?.headers?.Authorization)
      const path = window.location.pathname
      // Only treat 401 as an expired session when a Bearer token was actually sent.
      if (hadAuthHeader) {
        localStorage.removeItem(TOKEN_STORAGE_KEY)
        if (path !== '/login' && path !== '/register') {
          window.location.assign('/login')
        }
      }
    }
    return Promise.reject(error)
  },
)

const STATUS_FALLBACKS: Record<number, string> = {
  401: 'Please sign in to continue.',
  403: 'You do not have permission to perform this action.',
  404: 'The requested record was not found.',
  409: 'This action conflicts with the current record state.',
  422: 'Please check the entered details and try again.',
}

export function getApiErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (axios.isAxiosError<AnyApiErrorResponse>(error)) {
    const detail = error.response?.data?.detail
    if (typeof detail === 'string' && detail.trim().length > 0) {
      return detail
    }
    // Handle FastAPI default 422 validation error arrays.
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0]
      if (first && typeof first.msg === 'string' && first.msg.trim().length > 0) {
        const field = Array.isArray(first.loc)
          ? first.loc.filter((part) => part !== 'body').join('.')
          : ''
        return field ? `${field}: ${first.msg}` : first.msg
      }
    }
    const status = error.response?.status
    if (status && status in STATUS_FALLBACKS) {
      return STATUS_FALLBACKS[status]
    }
  }
  return fallback
}

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true
  }
  return axios.isAxiosError(error) && !error.response
}

export function getApiErrorCode(error: unknown): string | undefined {
  if (axios.isAxiosError<AnyApiErrorResponse>(error)) {
    const data = error.response?.data
    if (data && 'code' in data && typeof data.code === 'string' && data.code.trim().length > 0) {
      return data.code
    }
  }
  return undefined
}

export function getSlotConflictAlternatives(
  error: unknown,
): AllocationAlternative[] | undefined {
  if (axios.isAxiosError<AnyApiErrorResponse>(error)) {
    const data = error.response?.data
    if (
      data &&
      'alternatives' in data &&
      Array.isArray(data.alternatives)
    ) {
      return data.alternatives
    }
  }
  return undefined
}
