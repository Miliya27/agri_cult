import { AlertTriangle, ChevronDown, Loader2, Pencil, Plus, Tractor } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { listVillages } from '@/api/auth'
import {
  createMachine,
  listMachines,
  listMachineTypes,
  updateMachine,
} from '@/api/machines'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { TablePagination } from '@/components/admin/TablePagination'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { STRINGS } from '@/lib/strings'
import type { Machine, MachineStatus, MachineType, Village } from '@/types/api'

const PAGE_SIZE = 10
const MACHINE_STATUSES: MachineStatus[] = ['available', 'maintenance', 'broken', 'retired']

function isServiceDue(machine: Machine, typeMap: Map<number, MachineType>): boolean {
  if (typeof machine.service_due === 'boolean') {
    return machine.service_due
  }
  const interval = typeMap.get(machine.machine_type_id)?.service_interval_hours
  if (interval === null || interval === undefined || interval <= 0) return false
  const engineHours = Number(machine.engine_hours)
  const lastService = Number(machine.last_service_hours)
  if (!Number.isFinite(engineHours) || !Number.isFinite(lastService)) return false
  return engineHours - lastService >= interval
}

interface MachineFormErrors {
  typeId?: string
  name?: string
  villageId?: string
  engineHours?: string
  lastService?: string
}

function MachineFormBody({
  initialMachine,
  machineTypes,
  villages,
  onSave,
  onClose,
}: {
  initialMachine: Machine | null
  machineTypes: MachineType[]
  villages: Village[]
  onSave: () => Promise<void>
  onClose: () => void
}) {
  const isEdit = Boolean(initialMachine)
  const [typeId, setTypeId] = useState(
    initialMachine ? String(initialMachine.machine_type_id) : '',
  )
  const [name, setName] = useState(initialMachine?.name ?? '')
  const [registration, setRegistration] = useState(initialMachine?.registration ?? '')
  const [villageId, setVillageId] = useState(
    initialMachine ? String(initialMachine.home_village_id) : '',
  )
  const [engineHours, setEngineHours] = useState(initialMachine?.engine_hours ?? '0.0')
  const [lastService, setLastService] = useState(
    initialMachine?.last_service_hours ?? '0.0',
  )
  const [status, setStatus] = useState<MachineStatus>(initialMachine?.status ?? 'available')
  const [errors, setErrors] = useState<MachineFormErrors>({})
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitError(null)
    const nextErrors: MachineFormErrors = {}

    if (!isEdit && !typeId) nextErrors.typeId = 'Select a machine type.'
    if (!name.trim()) nextErrors.name = 'Enter a machine name.'
    if (!villageId) nextErrors.villageId = STRINGS.validation.villageRequired

    const parsedEngine = Number(engineHours)
    const parsedService = Number(lastService)
    if (!Number.isFinite(parsedEngine) || parsedEngine < 0) {
      nextErrors.engineHours = 'Enter valid engine hours.'
    }
    if (!Number.isFinite(parsedService) || parsedService < 0) {
      nextErrors.lastService = 'Enter valid service hours.'
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      if (initialMachine) {
        await updateMachine(initialMachine.id, {
          name: name.trim(),
          registration: registration.trim() || null,
          home_village_id: Number(villageId),
          engine_hours: parsedEngine.toFixed(1),
          last_service_hours: parsedService.toFixed(1),
          status,
        })
      } else {
        await createMachine({
          machine_type_id: Number(typeId),
          name: name.trim(),
          registration: registration.trim() || null,
          home_village_id: Number(villageId),
          engine_hours: parsedEngine.toFixed(1),
          last_service_hours: parsedService.toFixed(1),
          status,
        })
      }
      await onSave()
      toast.success(STRINGS.pages.admin.machineSavedToast)
      onClose()
    } catch (err) {
      setSubmitError(err)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {Boolean(submitError) && <ErrorMessage error={submitError} />}

      <FieldGroup>
        {!isEdit && (
          <Field data-invalid={Boolean(errors.typeId)}>
            <FieldLabel htmlFor="machine-type">
              {STRINGS.pages.admin.machineTypeLabel}
            </FieldLabel>
            <Select
              value={typeId}
              onValueChange={(value) => {
                setTypeId(value)
                if (errors.typeId) setErrors((prev) => ({ ...prev, typeId: undefined }))
              }}
              disabled={submitting}
            >
              <SelectTrigger id="machine-type" className="h-10 w-full">
                <SelectValue placeholder={STRINGS.pages.admin.allTypes} />
              </SelectTrigger>
              <SelectContent>
                {machineTypes.map((type) => (
                  <SelectItem key={type.id} value={String(type.id)}>
                    {type.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.typeId && <FieldError>{errors.typeId}</FieldError>}
          </Field>
        )}

        <Field data-invalid={Boolean(errors.name)}>
          <FieldLabel htmlFor="machine-name">{STRINGS.pages.admin.machineNameLabel}</FieldLabel>
          <Input
            id="machine-name"
            placeholder={STRINGS.pages.admin.machineNamePlaceholder}
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }))
            }}
            disabled={submitting}
            className="h-10"
          />
          {errors.name && <FieldError>{errors.name}</FieldError>}
        </Field>

        <Field>
          <FieldLabel htmlFor="machine-reg">{STRINGS.pages.admin.machineRegLabel}</FieldLabel>
          <Input
            id="machine-reg"
            placeholder={STRINGS.pages.admin.machineRegPlaceholder}
            value={registration}
            onChange={(event) => setRegistration(event.target.value)}
            disabled={submitting}
            className="h-10"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field data-invalid={Boolean(errors.villageId)}>
            <FieldLabel htmlFor="machine-village">
              {STRINGS.pages.admin.machineVillageLabel}
            </FieldLabel>
            <Select
              value={villageId}
              onValueChange={(value) => {
                setVillageId(value)
                if (errors.villageId) setErrors((prev) => ({ ...prev, villageId: undefined }))
              }}
              disabled={submitting}
            >
              <SelectTrigger id="machine-village" className="h-10 w-full">
                <SelectValue placeholder={STRINGS.auth.villagePlaceholder} />
              </SelectTrigger>
              <SelectContent>
                {villages.map((village) => (
                  <SelectItem key={village.id} value={String(village.id)}>
                    {village.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.villageId && <FieldError>{errors.villageId}</FieldError>}
          </Field>

          <Field>
            <FieldLabel htmlFor="machine-status">
              {STRINGS.pages.admin.machineStatusLabel}
            </FieldLabel>
            <Select
              value={status}
              onValueChange={(value) => setStatus(value as MachineStatus)}
              disabled={submitting}
            >
              <SelectTrigger id="machine-status" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MACHINE_STATUSES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {STRINGS.statuses[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field data-invalid={Boolean(errors.engineHours)}>
            <FieldLabel htmlFor="machine-hours">
              {STRINGS.pages.admin.machineEngineHoursLabel}
            </FieldLabel>
            <Input
              id="machine-hours"
              type="number"
              step="0.1"
              min="0"
              value={engineHours}
              onChange={(event) => setEngineHours(event.target.value)}
              disabled={submitting}
              className="h-10 tabular-nums"
            />
            {errors.engineHours && <FieldError>{errors.engineHours}</FieldError>}
          </Field>

          <Field data-invalid={Boolean(errors.lastService)}>
            <FieldLabel htmlFor="machine-service">
              {STRINGS.pages.admin.machineLastServiceLabel}
            </FieldLabel>
            <Input
              id="machine-service"
              type="number"
              step="0.1"
              min="0"
              value={lastService}
              onChange={(event) => setLastService(event.target.value)}
              disabled={submitting}
              className="h-10 tabular-nums"
            />
            {errors.lastService && <FieldError>{errors.lastService}</FieldError>}
          </Field>
        </div>
      </FieldGroup>

      <DialogFooter className="gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
          {STRINGS.common.cancel}
        </Button>
        <Button type="submit" disabled={submitting} className="gap-1.5">
          {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          <span>{submitting ? STRINGS.common.saving : STRINGS.common.save}</span>
        </Button>
      </DialogFooter>
    </form>
  )
}

export function AdminMachines() {
  const [machines, setMachines] = useState<Machine[]>([])
  const [machineTypes, setMachineTypes] = useState<MachineType[]>([])
  const [villages, setVillages] = useState<Village[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [statusError, setStatusError] = useState<unknown>(null)
  const [updatingStatusId, setUpdatingStatusId] = useState<number | null>(null)

  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [page, setPage] = useState(1)

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingMachine, setEditingMachine] = useState<Machine | null>(null)

  const refetchMachines = useCallback(async () => {
    const response = await listMachines({ limit: 100 })
    setMachines(response.items)
  }, [])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [machinesRes, typesRes, villagesRes] = await Promise.all([
        listMachines({ limit: 100 }),
        listMachineTypes(),
        listVillages(),
      ])
      setMachines(machinesRes.items)
      setMachineTypes(typesRes.items)
      setVillages(villagesRes.items)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([listMachines({ limit: 100 }), listMachineTypes(), listVillages()])
      .then(([machinesRes, typesRes, villagesRes]) => {
        if (!cancelled) {
          setMachines(machinesRes.items)
          setMachineTypes(typesRes.items)
          setVillages(villagesRes.items)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const typeMap = useMemo(
    () => new Map(machineTypes.map((type) => [type.id, type])),
    [machineTypes],
  )
  const villageNames = useMemo(
    () => new Map(villages.map((village) => [village.id, village.name])),
    [villages],
  )

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return machines.filter((machine) => {
      if (typeFilter !== 'all' && String(machine.machine_type_id) !== typeFilter) return false
      if (query) {
        const matchesName = machine.name.toLowerCase().includes(query)
        const matchesReg = (machine.registration ?? '').toLowerCase().includes(query)
        if (!matchesName && !matchesReg) return false
      }
      return true
    })
  }, [machines, search, typeFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  )

  const handleStatusChange = async (machineId: number, status: MachineStatus) => {
    setUpdatingStatusId(machineId)
    setStatusError(null)
    try {
      await updateMachine(machineId, { status })
      await refetchMachines()
      toast.success(STRINGS.pages.admin.machineStatusUpdatedToast)
    } catch (err) {
      setStatusError(err)
    } finally {
      setUpdatingStatusId(null)
    }
  }

  const hasFilters = Boolean(search.trim()) || typeFilter !== 'all'

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {STRINGS.pages.admin.machinesTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.admin.machinesSubtitle}
          </p>
        </div>
        <Button
          type="button"
          onClick={() => {
            setEditingMachine(null)
            setDialogOpen(true)
          }}
          className="h-10 gap-1.5 sm:w-auto"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>{STRINGS.pages.admin.addMachineAction}</span>
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          type="search"
          placeholder={STRINGS.pages.admin.searchPlaceholderMachines}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
          className="h-9 sm:max-w-xs"
        />

        <Select
          value={typeFilter}
          onValueChange={(value) => {
            setTypeFilter(value)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 sm:w-48">
            <SelectValue placeholder={STRINGS.pages.admin.allTypes} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{STRINGS.pages.admin.allTypes}</SelectItem>
            {machineTypes.map((type) => (
              <SelectItem key={type.id} value={String(type.id)}>
                {type.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {hasFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch('')
              setTypeFilter('all')
              setPage(1)
            }}
            className="h-9"
          >
            {STRINGS.pages.admin.clearFilters}
          </Button>
        )}
      </div>

      {Boolean(statusError) && <ErrorMessage error={statusError} />}

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <LoadingSpinner className="py-12" />
          ) : error ? (
            <ErrorMessage error={error} onRetry={() => void loadData()} />
          ) : paginated.length === 0 ? (
            <EmptyState
              icon={Tractor}
              title={STRINGS.pages.admin.machinesEmptyTitle}
              description={STRINGS.pages.admin.machinesEmptyDescription}
              className="py-10"
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{STRINGS.pages.admin.machineNameLabel}</TableHead>
                    <TableHead>{STRINGS.pages.admin.machineTypeLabel}</TableHead>
                    <TableHead>{STRINGS.pages.admin.machineVillageLabel}</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.machineEngineHoursLabel}
                    </TableHead>
                    <TableHead>Service</TableHead>
                    <TableHead>{STRINGS.pages.admin.machineStatusLabel}</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.pendingColAction}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginated.map((machine) => {
                    const serviceDue = isServiceDue(machine, typeMap)
                    const typeName =
                      machine.machine_type_name ??
                      typeMap.get(machine.machine_type_id)?.name
                    const villageName =
                      machine.home_village_name ??
                      villageNames.get(machine.home_village_id)

                    return (
                      <TableRow key={machine.id}>
                        <TableCell>
                          <div className="font-medium text-foreground">{machine.name}</div>
                          {machine.registration && (
                            <div className="text-xs text-muted-foreground">
                              {machine.registration}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>{typeName ?? `Type #${machine.machine_type_id}`}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {villageName ?? `Village #${machine.home_village_id}`}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {machine.engine_hours} hrs
                        </TableCell>
                        <TableCell>
                          {serviceDue ? (
                            <Badge
                              variant="outline"
                              className="gap-1 border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200"
                            >
                              <AlertTriangle className="size-3" aria-hidden="true" />
                              {STRINGS.pages.admin.machineServiceDue}
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {STRINGS.pages.admin.machineServiceOk}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={machine.status} />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={updatingStatusId === machine.id}
                                  className="h-8 gap-1"
                                >
                                  <span>{STRINGS.pages.admin.machineStatusLabel}</span>
                                  <ChevronDown className="size-3.5" aria-hidden="true" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                {MACHINE_STATUSES.map((statusOption) => (
                                  <DropdownMenuItem
                                    key={statusOption}
                                    disabled={statusOption === machine.status}
                                    onClick={() =>
                                      void handleStatusChange(machine.id, statusOption)
                                    }
                                  >
                                    {STRINGS.statuses[statusOption]}
                                  </DropdownMenuItem>
                                ))}
                              </DropdownMenuContent>
                            </DropdownMenu>

                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingMachine(machine)
                                setDialogOpen(true)
                              }}
                              className="h-8 gap-1"
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                              <span>{STRINGS.common.edit}</span>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>

              <TablePagination
                page={safePage}
                pageSize={PAGE_SIZE}
                total={filtered.length}
                onPageChange={setPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingMachine
                ? STRINGS.pages.admin.editMachineTitle
                : STRINGS.pages.admin.createMachineTitle}
            </DialogTitle>
            <DialogDescription>{STRINGS.pages.admin.machinesSubtitle}</DialogDescription>
          </DialogHeader>
          <MachineFormBody
            key={dialogOpen ? (editingMachine?.id ?? 'new') : 'closed'}
            initialMachine={editingMachine}
            machineTypes={machineTypes}
            villages={villages}
            onSave={refetchMachines}
            onClose={() => setDialogOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </section>
  )
}
