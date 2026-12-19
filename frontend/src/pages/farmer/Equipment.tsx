import { Tractor, Wrench } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listMachineTypes } from '@/api/machines'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { formatDeposit, formatRateWithUnit } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type { MachineType } from '@/types/api'

export function FarmerEquipment() {
  const [machineTypes, setMachineTypes] = useState<MachineType[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const loadEquipment = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await listMachineTypes()
      setMachineTypes(response.items)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    listMachineTypes()
      .then((response) => {
        if (!cancelled) {
          setMachineTypes(response.items)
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
  }, [])

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {STRINGS.pages.farmer.equipmentTitle}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {STRINGS.pages.farmer.equipmentSubtitle}
        </p>
      </div>

      {loading ? (
        <LoadingSpinner className="py-16" />
      ) : error ? (
        <ErrorMessage error={error} onRetry={() => void loadEquipment()} />
      ) : machineTypes.length === 0 ? (
        <EmptyState
          icon={Tractor}
          title={STRINGS.pages.farmer.equipmentEmptyTitle}
          description={STRINGS.pages.farmer.equipmentEmptyDescription}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {machineTypes.map((machineType) => {
            const hasDeposit = Number(machineType.deposit) > 0
            const Icon = machineType.code === 'small_tool' ? Wrench : Tractor

            return (
              <Card key={machineType.id} className="flex flex-col">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
                        <Icon className="size-5" aria-hidden="true" />
                      </div>
                      <div>
                        <CardTitle className="text-base font-semibold">
                          {machineType.name}
                        </CardTitle>
                        <CardDescription>
                          {machineType.needs_operator
                            ? STRINGS.pages.farmer.equipmentOperatorIncluded
                            : STRINGS.pages.farmer.equipmentNoOperator}
                        </CardDescription>
                      </div>
                    </div>
                    {machineType.is_assumed_rate && (
                      <Badge
                        variant="outline"
                        className="shrink-0 border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200"
                      >
                        {STRINGS.pages.farmer.equipmentAssumedRate}
                      </Badge>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="flex-1 space-y-2">
                  <p className="text-xl font-semibold tabular-nums text-foreground">
                    {formatRateWithUnit(machineType.rate, machineType.billing_unit)}
                  </p>
                  {hasDeposit && (
                    <p className="text-sm text-muted-foreground">
                      + {formatDeposit(machineType.deposit)}
                    </p>
                  )}
                </CardContent>

                <CardFooter className="border-t pt-3">
                  <Button asChild className="h-10 w-full">
                    <Link to={`/farmer/book?machineTypeId=${machineType.id}`}>
                      {STRINGS.pages.farmer.equipmentRequestAction}
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}
    </section>
  )
}
