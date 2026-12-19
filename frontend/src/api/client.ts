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
      localStorage.removeItem(TOKEN_STORAGE_KEY)
      // Avoid a redirect loop when already on /login.
      if (window.location.pathname !== '/login') {
        window.location.assign('/login')
      }
    }
    return Promise.reject(error)
  },
)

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
        return first.msg
      }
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
