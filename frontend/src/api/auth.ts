import { apiClient } from '@/api/client'
import type {
  LoginRequest,
  LoginResponse,
  MeResponse,
  PaginatedResponse,
  RegisterRequest,
  RegisterResponse,
  Village,
} from '@/types/api'

export async function register(payload: RegisterRequest): Promise<RegisterResponse> {
  const { data } = await apiClient.post<RegisterResponse>('/auth/register', payload)
  return data
}

export async function login(payload: LoginRequest): Promise<LoginResponse> {
  const { data } = await apiClient.post<LoginResponse>('/auth/login', payload)
  return data
}

export async function getMe(): Promise<MeResponse> {
  const { data } = await apiClient.get<MeResponse>('/auth/me')
  return data
}

export async function listVillages(): Promise<PaginatedResponse<Village>> {
  const { data } = await apiClient.get<PaginatedResponse<Village>>('/villages')
  return data
}
