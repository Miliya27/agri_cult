import { MapPin, Phone, User } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { listVillages } from '@/api/auth'
import { getFarmer } from '@/api/farmers'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useAuth } from '@/context/AuthContext'
import { STRINGS } from '@/lib/strings'
import type { Farmer } from '@/types/api'

export function FarmerProfile() {
  const { user } = useAuth()
  const farmerId = user?.farmer_id

  const [farmer, setFarmer] = useState<Farmer | null>(null)
  const [villageName, setVillageName] = useState<string | null>(null)
  const [loading, setLoading] = useState(Boolean(farmerId))
  const [error, setError] = useState<unknown>(null)

  const loadProfile = useCallback(async () => {
    if (!farmerId) return
    setLoading(true)
    setError(null)
    try {
      const [farmerRes, villagesRes] = await Promise.all([
        getFarmer(farmerId),
        listVillages(),
      ])
      setFarmer(farmerRes)
      const matchedVillage = villagesRes.items.find(
        (village) => village.id === farmerRes.village_id,
      )
      setVillageName(farmerRes.village_name ?? matchedVillage?.name ?? null)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [farmerId])

  useEffect(() => {
    if (!farmerId) return
    let cancelled = false
    Promise.all([getFarmer(farmerId), listVillages()])
      .then(([farmerRes, villagesRes]) => {
        if (!cancelled) {
          setFarmer(farmerRes)
          const matchedVillage = villagesRes.items.find(
            (village) => village.id === farmerRes.village_id,
          )
          setVillageName(farmerRes.village_name ?? matchedVillage?.name ?? null)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [farmerId])

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {STRINGS.pages.farmer.profileTitle}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {STRINGS.pages.farmer.profileSubtitle}
        </p>
      </div>

      {!farmerId ? (
        <ErrorMessage message={STRINGS.pages.farmer.profileMissingFarmerId} />
      ) : loading ? (
        <LoadingSpinner className="py-16" />
      ) : error ? (
        <ErrorMessage error={error} onRetry={() => void loadProfile()} />
      ) : farmer ? (
        <Card>
          <CardHeader className="pb-4">
            <div className="flex items-center gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                <User className="size-5" aria-hidden="true" />
              </div>
              <div>
                <CardTitle className="text-lg">{farmer.name}</CardTitle>
                <CardDescription>{STRINGS.roles.farmer}</CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent>
            <dl className="divide-y divide-border text-sm">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="flex items-center gap-2 text-muted-foreground">
                  <User className="size-4" aria-hidden="true" />
                  <span>{STRINGS.pages.farmer.profileNameLabel}</span>
                </dt>
                <dd className="font-medium text-foreground">{farmer.name}</dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="flex items-center gap-2 text-muted-foreground">
                  <Phone className="size-4" aria-hidden="true" />
                  <span>{STRINGS.pages.farmer.profilePhoneLabel}</span>
                </dt>
                <dd className="font-medium tabular-nums text-foreground">{farmer.phone}</dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="flex items-center gap-2 text-muted-foreground">
                  <MapPin className="size-4" aria-hidden="true" />
                  <span>{STRINGS.pages.farmer.profileVillageLabel}</span>
                </dt>
                <dd className="font-medium text-foreground">
                  {villageName ?? `Village #${farmer.village_id}`}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted-foreground">
                  {STRINGS.pages.farmer.profileGroupRateLabel}
                </dt>
                <dd className="font-medium text-foreground">
                  {farmer.group_rate_name ??
                    (farmer.group_rate_id != null
                      ? `Group rate #${farmer.group_rate_id}`
                      : STRINGS.pages.farmer.profileNoGroupRate)}
                </dd>
              </div>

              {farmer.address_note && (
                <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-muted-foreground">
                    {STRINGS.pages.farmer.profileAddressLabel}
                  </dt>
                  <dd className="font-medium text-foreground">{farmer.address_note}</dd>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>
      ) : null}
    </section>
  )
}
