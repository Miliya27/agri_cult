import { apiClient } from '@/api/client'
import type {
  AnalyticsDateRangeParams,
  AnalyticsSummary,
  DuesByVillageItem,
  OperatorPaymentItem,
  RevenueByMachineItem,
  RevenueTrendGroup,
  RevenueTrendResponse,
  UtilisationItem,
} from '@/types/api'

export async function getAnalyticsSummary(): Promise<AnalyticsSummary> {
  const { data } = await apiClient.get<AnalyticsSummary>('/analytics/summary')
  return data
}

export async function getRevenueByMachine(): Promise<{ items: RevenueByMachineItem[] }> {
  const { data } = await apiClient.get<{ items: RevenueByMachineItem[] }>(
    '/analytics/revenue-by-machine',
  )
  return data
}

export async function getUtilisation(
  params?: AnalyticsDateRangeParams,
): Promise<{ items: UtilisationItem[] }> {
  const { data } = await apiClient.get<{ items: UtilisationItem[] }>(
    '/analytics/utilisation',
    { params },
  )
  return data
}

export async function getDuesByVillage(): Promise<{ items: DuesByVillageItem[] }> {
  const { data } = await apiClient.get<{ items: DuesByVillageItem[] }>(
    '/analytics/dues-by-village',
  )
  return data
}

export async function getRevenueTrend(
  group: RevenueTrendGroup = 'day',
): Promise<RevenueTrendResponse> {
  const { data } = await apiClient.get<RevenueTrendResponse>('/analytics/revenue-trend', {
    params: { group },
  })
  return data
}

export async function getOperatorPayments(): Promise<{ items: OperatorPaymentItem[] }> {
  const { data } = await apiClient.get<{ items: OperatorPaymentItem[] }>(
    '/analytics/operator-payments',
  )
  return data
}
