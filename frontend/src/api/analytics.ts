import { apiClient } from '@/api/client'
import { withMock } from '@/api/mock'
import {
  mockAnalyticsSummary,
  mockDuesByVillage,
  mockRevenueByMachine,
  mockUtilisation,
} from '@/api/mock/fixtures'
import type {
  AnalyticsDateRangeParams,
  AnalyticsSummary,
  DuesByVillageItem,
  PaginatedResponse,
  RevenueByMachineItem,
  UtilisationItem,
} from '@/types/api'

export async function getAnalyticsSummary(
  params?: AnalyticsDateRangeParams,
): Promise<AnalyticsSummary> {
  return withMock(
    () => mockAnalyticsSummary,
    async () => {
      const { data } = await apiClient.get<AnalyticsSummary>('/analytics/summary', { params })
      return data
    },
  )
}

export async function getRevenueByMachine(
  params?: AnalyticsDateRangeParams,
): Promise<PaginatedResponse<RevenueByMachineItem>> {
  return withMock(
    () => ({
      items: mockRevenueByMachine,
      total: mockRevenueByMachine.length,
    }),
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<RevenueByMachineItem>>(
        '/analytics/revenue-by-machine',
        { params },
      )
      return data
    },
  )
}

export async function getUtilisation(
  params?: AnalyticsDateRangeParams,
): Promise<PaginatedResponse<UtilisationItem>> {
  return withMock(
    () => ({
      items: mockUtilisation,
      total: mockUtilisation.length,
    }),
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<UtilisationItem>>(
        '/analytics/utilisation',
        { params },
      )
      return data
    },
  )
}

export async function getDuesByVillage(
  params?: AnalyticsDateRangeParams,
): Promise<PaginatedResponse<DuesByVillageItem>> {
  return withMock(
    () => ({
      items: mockDuesByVillage,
      total: mockDuesByVillage.length,
    }),
    async () => {
      const { data } = await apiClient.get<PaginatedResponse<DuesByVillageItem>>(
        '/analytics/dues-by-village',
        { params },
      )
      return data
    },
  )
}
