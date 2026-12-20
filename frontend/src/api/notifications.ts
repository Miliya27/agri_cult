import { apiClient } from '@/api/client'
import type {
  NotificationItem,
  NotificationListParams,
  PaginatedResponse,
} from '@/types/api'

export async function listNotifications(
  params?: NotificationListParams,
): Promise<PaginatedResponse<NotificationItem>> {
  const { data } = await apiClient.get<PaginatedResponse<NotificationItem>>('/notifications', {
    params,
  })
  return data
}

export async function markNotificationRead(id: number): Promise<NotificationItem> {
  const { data } = await apiClient.patch<NotificationItem>(`/notifications/${id}/read`)
  return data
}
