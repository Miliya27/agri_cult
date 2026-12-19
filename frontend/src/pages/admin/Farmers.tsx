import { Eye, Loader2, Pencil, Plus, Users } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { listVillages } from '@/api/auth'
import { createFarmer, listFarmers, updateFarmer } from '@/api/farmers'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { FarmerDetailDrawer } from '@/components/admin/FarmerDetailDrawer'
import { TablePagination } from '@/components/admin/TablePagination'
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
import { STRINGS } from '@/lib/strings'
import type { Farmer, Village } from '@/types/api'

const PAGE_SIZE = 10

interface FarmerFormErrors {
  name?: string
  phone?: string
  password?: string
  villageId?: string
}

function FarmerFormBody({
  initialFarmer,
  villages,
  onSave,
  onClose,
}: {
  initialFarmer: Farmer | null
  villages: Village[]
  onSave: () => Promise<void>
  onClose: () => void
}) {
  const isEdit = Boolean(initialFarmer)
  const [name, setName] = useState(initialFarmer?.name ?? '')
  const [phone, setPhone] = useState(initialFarmer?.phone ?? '')
  const [password, setPassword] = useState('')
  const [villageId, setVillageId] = useState(
    initialFarmer ? String(initialFarmer.village_id) : '',
  )
  const [addressNote, setAddressNote] = useState(initialFarmer?.address_note ?? '')
  const [errors, setErrors] = useState<FarmerFormErrors>({})
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitError(null)
    const nextErrors: FarmerFormErrors = {}

    if (!name.trim()) nextErrors.name = STRINGS.validation.nameRequired
    if (!isEdit) {
      if (!/^\d{10}$/.test(phone.trim())) nextErrors.phone = STRINGS.validation.phoneInvalid
      if (password.length < 8) nextErrors.password = STRINGS.validation.passwordMinLength
    }
    if (!villageId) nextErrors.villageId = STRINGS.validation.villageRequired

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      if (initialFarmer) {
        await updateFarmer(initialFarmer.id, {
          name: name.trim(),
          village_id: Number(villageId),
          address_note: addressNote.trim() || null,
        })
      } else {
        await createFarmer({
          name: name.trim(),
          phone: phone.trim(),
          password,
          village_id: Number(villageId),
          address_note: addressNote.trim() || null,
        })
      }
      await onSave()
      toast.success(STRINGS.pages.admin.farmerSavedToast)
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
        <Field data-invalid={Boolean(errors.name)}>
          <FieldLabel htmlFor="farmer-name">{STRINGS.auth.nameLabel}</FieldLabel>
          <Input
            id="farmer-name"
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

        {!isEdit && (
          <>
            <Field data-invalid={Boolean(errors.phone)}>
              <FieldLabel htmlFor="farmer-phone">{STRINGS.auth.phoneLabel}</FieldLabel>
              <Input
                id="farmer-phone"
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
              <FieldLabel htmlFor="farmer-password">{STRINGS.auth.passwordLabel}</FieldLabel>
              <Input
                id="farmer-password"
                type="password"
                placeholder={STRINGS.auth.passwordPlaceholder}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value)
                  if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }))
                }}
                disabled={submitting}
                className="h-10"
              />
              {errors.password && <FieldError>{errors.password}</FieldError>}
            </Field>
          </>
        )}

        <Field data-invalid={Boolean(errors.villageId)}>
          <FieldLabel htmlFor="farmer-village">{STRINGS.auth.villageLabel}</FieldLabel>
          <Select
            value={villageId}
            onValueChange={(value) => {
              setVillageId(value)
              if (errors.villageId) setErrors((prev) => ({ ...prev, villageId: undefined }))
            }}
            disabled={submitting}
          >
            <SelectTrigger id="farmer-village" className="h-10 w-full">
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
          <FieldLabel htmlFor="farmer-address">
            {STRINGS.pages.admin.farmerAddressLabel}
          </FieldLabel>
          <Input
            id="farmer-address"
            placeholder={STRINGS.pages.admin.farmerAddressPlaceholder}
            value={addressNote}
            onChange={(event) => setAddressNote(event.target.value)}
            disabled={submitting}
            className="h-10"
          />
        </Field>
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

export function AdminFarmers() {
  const [farmers, setFarmers] = useState<Farmer[]>([])
  const [villages, setVillages] = useState<Village[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const [search, setSearch] = useState('')
  const [villageFilter, setVillageFilter] = useState('all')
  const [page, setPage] = useState(1)

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingFarmer, setEditingFarmer] = useState<Farmer | null>(null)
  const [viewingFarmer, setViewingFarmer] = useState<Farmer | null>(null)

  const refetchFarmers = useCallback(async () => {
    const response = await listFarmers({ limit: 100 })
    setFarmers(response.items)
  }, [])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [farmersRes, villagesRes] = await Promise.all([
        listFarmers({ limit: 100 }),
        listVillages(),
      ])
      setFarmers(farmersRes.items)
      setVillages(villagesRes.items)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([listFarmers({ limit: 100 }), listVillages()])
      .then(([farmersRes, villagesRes]) => {
        if (!cancelled) {
          setFarmers(farmersRes.items)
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

  const villageNames = useMemo(
    () => new Map(villages.map((village) => [village.id, village.name])),
    [villages],
  )

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return farmers.filter((farmer) => {
      if (villageFilter !== 'all' && String(farmer.village_id) !== villageFilter) return false
      if (query) {
        const matchesName = farmer.name.toLowerCase().includes(query)
        const matchesPhone = farmer.phone.toLowerCase().includes(query)
        if (!matchesName && !matchesPhone) return false
      }
      return true
    })
  }, [farmers, search, villageFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  )

  const hasFilters = Boolean(search.trim()) || villageFilter !== 'all'

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {STRINGS.pages.admin.farmersTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.admin.farmersSubtitle}
          </p>
        </div>
        <Button
          type="button"
          onClick={() => {
            setEditingFarmer(null)
            setDialogOpen(true)
          }}
          className="h-10 gap-1.5 sm:w-auto"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>{STRINGS.pages.admin.addFarmerAction}</span>
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          type="search"
          placeholder={STRINGS.pages.admin.searchPlaceholderFarmers}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
          className="h-9 sm:max-w-xs"
        />

        <Select
          value={villageFilter}
          onValueChange={(value) => {
            setVillageFilter(value)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 sm:w-44">
            <SelectValue placeholder={STRINGS.pages.admin.allVillages} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{STRINGS.pages.admin.allVillages}</SelectItem>
            {villages.map((village) => (
              <SelectItem key={village.id} value={String(village.id)}>
                {village.name}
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
              setVillageFilter('all')
              setPage(1)
            }}
            className="h-9"
          >
            {STRINGS.pages.admin.clearFilters}
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <LoadingSpinner className="py-12" />
          ) : error ? (
            <ErrorMessage error={error} onRetry={() => void loadData()} />
          ) : paginated.length === 0 ? (
            <EmptyState
              icon={Users}
              title={STRINGS.pages.admin.farmersEmptyTitle}
              description={STRINGS.pages.admin.farmersEmptyDescription}
              className="py-10"
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{STRINGS.auth.nameLabel}</TableHead>
                    <TableHead>{STRINGS.auth.phoneLabel}</TableHead>
                    <TableHead>{STRINGS.auth.villageLabel}</TableHead>
                    <TableHead>{STRINGS.pages.farmer.profileGroupRateLabel}</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.pendingColAction}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginated.map((farmer) => {
                    const villageName =
                      farmer.village_name ?? villageNames.get(farmer.village_id)
                    return (
                      <TableRow key={farmer.id}>
                        <TableCell className="font-medium">{farmer.name}</TableCell>
                        <TableCell className="tabular-nums text-muted-foreground">
                          {farmer.phone}
                        </TableCell>
                        <TableCell>{villageName ?? `Village #${farmer.village_id}`}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {farmer.group_rate_name ??
                            (farmer.group_rate_id != null
                              ? `Group rate #${farmer.group_rate_id}`
                              : STRINGS.pages.farmer.profileNoGroupRate)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setViewingFarmer(farmer)}
                              className="h-8 gap-1"
                            >
                              <Eye className="size-3.5" aria-hidden="true" />
                              <span>{STRINGS.pages.admin.farmerViewDetails}</span>
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingFarmer(farmer)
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
              {editingFarmer
                ? STRINGS.pages.admin.editFarmerTitle
                : STRINGS.pages.admin.createFarmerTitle}
            </DialogTitle>
            <DialogDescription>{STRINGS.pages.admin.farmersSubtitle}</DialogDescription>
          </DialogHeader>
          <FarmerFormBody
            key={dialogOpen ? (editingFarmer?.id ?? 'new') : 'closed'}
            initialFarmer={editingFarmer}
            villages={villages}
            onSave={refetchFarmers}
            onClose={() => setDialogOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <FarmerDetailDrawer
        farmer={viewingFarmer}
        villageName={
          viewingFarmer
            ? (viewingFarmer.village_name ?? villageNames.get(viewingFarmer.village_id))
            : undefined
        }
        onClose={() => setViewingFarmer(null)}
      />
    </section>
  )
}
