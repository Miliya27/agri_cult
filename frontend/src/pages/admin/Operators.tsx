import { Check, HardHat, Loader2, Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { listVillages } from '@/api/auth'
import {
  createOperator,
  listMachineTypes,
  listOperators,
  updateOperator,
} from '@/api/machines'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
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
import { sanitizePhoneInput } from '@/lib/auth-validation'
import { formatInr } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import { cn } from '@/lib/utils'
import type { MachineType, MachineTypeCode, Operator, Village } from '@/types/api'

const PAGE_SIZE = 10

interface OperatorFormErrors {
  name?: string
  phone?: string
  password?: string
  villageId?: string
  dailyWage?: string
  skills?: string
}

function OperatorFormBody({
  initialOperator,
  machineTypes,
  villages,
  onSave,
  onClose,
}: {
  initialOperator: Operator | null
  machineTypes: MachineType[]
  villages: Village[]
  onSave: () => Promise<void>
  onClose: () => void
}) {
  const isEdit = Boolean(initialOperator)
  const [name, setName] = useState(initialOperator?.name ?? '')
  const [phone, setPhone] = useState(initialOperator?.phone ?? '')
  const [password, setPassword] = useState('')
  const [villageId, setVillageId] = useState(
    initialOperator ? String(initialOperator.home_village_id) : '',
  )
  const [dailyWage, setDailyWage] = useState(initialOperator?.daily_wage ?? '')
  const [skills, setSkills] = useState<MachineTypeCode[]>(initialOperator?.skills ?? [])
  const [isAvailable, setIsAvailable] = useState(initialOperator?.is_available ?? true)
  const [errors, setErrors] = useState<OperatorFormErrors>({})
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  const selectableTypes = machineTypes.filter((type) => type.needs_operator)

  const toggleSkill = (code: MachineTypeCode) => {
    setSkills((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    )
    if (errors.skills) setErrors((prev) => ({ ...prev, skills: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitError(null)
    const nextErrors: OperatorFormErrors = {}

    if (!isEdit) {
      if (!name.trim()) nextErrors.name = STRINGS.validation.nameRequired
      if (!/^\d{10}$/.test(phone.trim())) nextErrors.phone = STRINGS.validation.phoneInvalid
      if (password.length < 8) nextErrors.password = STRINGS.validation.passwordMinLength
    }
    if (!villageId) nextErrors.villageId = STRINGS.validation.villageRequired

    const parsedWage = Number(dailyWage)
    if (!dailyWage.trim() || !Number.isFinite(parsedWage) || parsedWage <= 0) {
      nextErrors.dailyWage = STRINGS.pages.admin.operatorWageError
    }
    if (skills.length === 0) {
      nextErrors.skills = STRINGS.pages.admin.operatorSkillsError
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      if (initialOperator) {
        await updateOperator(initialOperator.id, {
          home_village_id: Number(villageId),
          daily_wage: parsedWage.toFixed(2),
          skills,
          is_available: isAvailable,
        })
      } else {
        await createOperator({
          name: name.trim(),
          phone: phone.trim(),
          password,
          home_village_id: Number(villageId),
          daily_wage: parsedWage.toFixed(2),
          skills,
          is_available: isAvailable,
        })
      }
      await onSave()
      toast.success(STRINGS.pages.admin.operatorSavedToast)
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
          <>
            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor="operator-name">{STRINGS.auth.nameLabel}</FieldLabel>
              <Input
                id="operator-name"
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.phone)}>
                <FieldLabel htmlFor="operator-phone">{STRINGS.auth.phoneLabel}</FieldLabel>
                <Input
                  id="operator-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(event) => {
                    setPhone(sanitizePhoneInput(event.target.value))
                    if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }))
                  }}
                  disabled={submitting}
                  className="h-10"
                />
                {errors.phone && <FieldError>{errors.phone}</FieldError>}
              </Field>

              <Field data-invalid={Boolean(errors.password)}>
                <FieldLabel htmlFor="operator-password">
                  {STRINGS.auth.passwordLabel}
                </FieldLabel>
                <Input
                  id="operator-password"
                  type="password"
                  placeholder={STRINGS.auth.passwordPlaceholder}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    if (errors.password) {
                      setErrors((prev) => ({ ...prev, password: undefined }))
                    }
                  }}
                  disabled={submitting}
                  className="h-10"
                />
                {errors.password && <FieldError>{errors.password}</FieldError>}
              </Field>
            </div>
          </>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field data-invalid={Boolean(errors.villageId)}>
            <FieldLabel htmlFor="operator-village">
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
              <SelectTrigger id="operator-village" className="h-10 w-full">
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

          <Field data-invalid={Boolean(errors.dailyWage)}>
            <FieldLabel htmlFor="operator-wage">
              {STRINGS.pages.admin.operatorWageLabel}
            </FieldLabel>
            <Input
              id="operator-wage"
              type="number"
              step="1"
              min="1"
              value={dailyWage}
              onChange={(event) => {
                setDailyWage(event.target.value)
                if (errors.dailyWage) setErrors((prev) => ({ ...prev, dailyWage: undefined }))
              }}
              disabled={submitting}
              className="h-10 tabular-nums"
            />
            {errors.dailyWage && <FieldError>{errors.dailyWage}</FieldError>}
          </Field>
        </div>

        {/* Skills multiselect */}
        <Field data-invalid={Boolean(errors.skills)}>
          <FieldLabel>{STRINGS.pages.admin.operatorSkillsLabel}</FieldLabel>
          <div className="flex flex-wrap gap-2" role="group" aria-label={STRINGS.pages.admin.operatorSkillsLabel}>
            {selectableTypes.map((type) => {
              const selected = skills.includes(type.code)
              return (
                <button
                  key={type.code}
                  type="button"
                  onClick={() => toggleSkill(type.code)}
                  aria-pressed={selected}
                  disabled={submitting}
                  className={cn(
                    'inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition-colors',
                    selected
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {selected && <Check className="size-3.5" aria-hidden="true" />}
                  <span>{type.name}</span>
                </button>
              )
            })}
          </div>
          {errors.skills && <FieldError>{errors.skills}</FieldError>}
        </Field>

        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground">
          <input
            type="checkbox"
            checked={isAvailable}
            onChange={(event) => setIsAvailable(event.target.checked)}
            disabled={submitting}
            className="size-4 rounded border-input accent-primary"
          />
          <span>{STRINGS.pages.admin.operatorAvailableLabel}</span>
        </label>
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

export function AdminOperators() {
  const [operators, setOperators] = useState<Operator[]>([])
  const [machineTypes, setMachineTypes] = useState<MachineType[]>([])
  const [villages, setVillages] = useState<Village[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [toggleError, setToggleError] = useState<unknown>(null)
  const [togglingId, setTogglingId] = useState<number | null>(null)

  const [search, setSearch] = useState('')
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available' | 'unavailable'>('all')
  const [page, setPage] = useState(1)

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingOperator, setEditingOperator] = useState<Operator | null>(null)

  const refetchOperators = useCallback(async () => {
    const response = await listOperators({ limit: 100 })
    setOperators(response.items)
  }, [])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [operatorsRes, typesRes, villagesRes] = await Promise.all([
        listOperators({ limit: 100 }),
        listMachineTypes(),
        listVillages(),
      ])
      setOperators(operatorsRes.items)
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
    Promise.all([listOperators({ limit: 100 }), listMachineTypes(), listVillages()])
      .then(([operatorsRes, typesRes, villagesRes]) => {
        if (!cancelled) {
          setOperators(operatorsRes.items)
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

  const typeLabelMap = useMemo(
    () => new Map(machineTypes.map((type) => [type.code, type.name])),
    [machineTypes],
  )
  const villageNames = useMemo(
    () => new Map(villages.map((village) => [village.id, village.name])),
    [villages],
  )

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return operators.filter((operator) => {
      if (availabilityFilter === 'available' && !operator.is_available) return false
      if (availabilityFilter === 'unavailable' && operator.is_available) return false
      if (query) {
        const matchesName = operator.name.toLowerCase().includes(query)
        const matchesPhone = operator.phone.toLowerCase().includes(query)
        if (!matchesName && !matchesPhone) return false
      }
      return true
    })
  }, [operators, search, availabilityFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  )

  const handleToggleAvailability = async (operator: Operator) => {
    setTogglingId(operator.id)
    setToggleError(null)
    try {
      await updateOperator(operator.id, { is_available: !operator.is_available })
      await refetchOperators()
      toast.success(STRINGS.pages.admin.operatorAvailabilityToast)
    } catch (err) {
      setToggleError(err)
    } finally {
      setTogglingId(null)
    }
  }

  const hasFilters = Boolean(search.trim()) || availabilityFilter !== 'all'

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {STRINGS.pages.admin.operatorsTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.admin.operatorsSubtitle}
          </p>
        </div>
        <Button
          type="button"
          onClick={() => {
            setEditingOperator(null)
            setDialogOpen(true)
          }}
          className="h-10 gap-1.5 sm:w-auto"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>{STRINGS.pages.admin.addOperatorAction}</span>
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          type="search"
          placeholder={STRINGS.pages.admin.searchPlaceholderOperators}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
          className="h-9 sm:max-w-xs"
        />

        <Select
          value={availabilityFilter}
          onValueChange={(value) => {
            setAvailabilityFilter(value as 'all' | 'available' | 'unavailable')
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 sm:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{STRINGS.pages.admin.allAvailability}</SelectItem>
            <SelectItem value="available">{STRINGS.pages.admin.availableLabel}</SelectItem>
            <SelectItem value="unavailable">{STRINGS.pages.admin.unavailableLabel}</SelectItem>
          </SelectContent>
        </Select>

        {hasFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch('')
              setAvailabilityFilter('all')
              setPage(1)
            }}
            className="h-9"
          >
            {STRINGS.pages.admin.clearFilters}
          </Button>
        )}
      </div>

      {Boolean(toggleError) && <ErrorMessage error={toggleError} />}

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <LoadingSpinner className="py-12" />
          ) : error ? (
            <ErrorMessage error={error} onRetry={() => void loadData()} />
          ) : paginated.length === 0 ? (
            <EmptyState
              icon={HardHat}
              title={STRINGS.pages.admin.operatorsEmptyTitle}
              description={STRINGS.pages.admin.operatorsEmptyDescription}
              className="py-10"
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{STRINGS.auth.nameLabel}</TableHead>
                    <TableHead>{STRINGS.auth.phoneLabel}</TableHead>
                    <TableHead>{STRINGS.pages.admin.machineVillageLabel}</TableHead>
                    <TableHead>Skills</TableHead>
                    <TableHead className="text-right">Daily wage</TableHead>
                    <TableHead>Availability</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.pendingColAction}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginated.map((operator) => {
                    const villageName =
                      operator.home_village_name ??
                      villageNames.get(operator.home_village_id)
                    return (
                      <TableRow key={operator.id}>
                        <TableCell className="font-medium">{operator.name}</TableCell>
                        <TableCell className="tabular-nums text-muted-foreground">
                          {operator.phone}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {villageName ?? `Village #${operator.home_village_id}`}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {operator.skills.map((skill) => (
                              <Badge key={skill} variant="secondary" className="text-xs">
                                {typeLabelMap.get(skill) ?? skill}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatInr(operator.daily_wage)}
                        </TableCell>
                        <TableCell>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={operator.is_available}
                            disabled={togglingId === operator.id}
                            onClick={() => void handleToggleAvailability(operator)}
                            className={cn(
                              'inline-flex h-7 items-center rounded-full border px-2.5 text-xs font-medium transition-colors',
                              operator.is_available
                                ? 'border-primary/30 bg-accent text-accent-foreground hover:bg-accent/80'
                                : 'border-border bg-secondary text-muted-foreground hover:bg-muted',
                            )}
                          >
                            {operator.is_available
                              ? STRINGS.pages.admin.availableLabel
                              : STRINGS.pages.admin.unavailableLabel}
                          </button>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingOperator(operator)
                              setDialogOpen(true)
                            }}
                            className="h-8 gap-1"
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                            <span>{STRINGS.common.edit}</span>
                          </Button>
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
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingOperator
                ? STRINGS.pages.admin.editOperatorTitle
                : STRINGS.pages.admin.createOperatorTitle}
            </DialogTitle>
            <DialogDescription>{STRINGS.pages.admin.operatorsSubtitle}</DialogDescription>
          </DialogHeader>
          <OperatorFormBody
            key={dialogOpen ? (editingOperator?.id ?? 'new') : 'closed'}
            initialOperator={editingOperator}
            machineTypes={machineTypes}
            villages={villages}
            onSave={refetchOperators}
            onClose={() => setDialogOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </section>
  )
}
