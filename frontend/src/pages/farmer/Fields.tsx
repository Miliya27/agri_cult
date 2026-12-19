import { Loader2, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { listVillages } from '@/api/auth'
import { createField, deleteField, listFields, updateField } from '@/api/fields'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { FieldFormDialog } from '@/components/farmer/FieldFormDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuth } from '@/context/AuthContext'
import { getCropLabel } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type { CreateFieldRequest, Field as FieldRecord, Village } from '@/types/api'

export function FarmerFields() {
  const { user } = useAuth()
  const farmerId = user?.farmer_id

  const [fields, setFields] = useState<FieldRecord[]>([])
  const [villages, setVillages] = useState<Village[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editingField, setEditingField] = useState<FieldRecord | null>(null)

  const [deletingField, setDeletingField] = useState<FieldRecord | null>(null)
  const [deleteError, setDeleteError] = useState<unknown>(null)
  const [deleting, setDeleting] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [fieldsRes, villagesRes] = await Promise.all([
        listFields({ limit: 100 }),
        listVillages(),
      ])
      setFields(fieldsRes.items)
      setVillages(villagesRes.items)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  const refetchFields = useCallback(async () => {
    const fieldsRes = await listFields({ limit: 100 })
    setFields(fieldsRes.items)
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([listFields({ limit: 100 }), listVillages()])
      .then(([fieldsRes, villagesRes]) => {
        if (!cancelled) {
          setFields(fieldsRes.items)
          setVillages(villagesRes.items)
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

  const villageNames = useMemo(
    () => new Map(villages.map((village) => [village.id, village.name])),
    [villages],
  )

  const visibleFields = useMemo(() => {
    if (farmerId === undefined) return fields
    return fields.filter((field) => field.farmer_id === farmerId)
  }, [fields, farmerId])

  const openAddDialog = () => {
    setEditingField(null)
    setFormOpen(true)
  }

  const openEditDialog = (field: FieldRecord) => {
    setEditingField(field)
    setFormOpen(true)
  }

  const handleSave = async (payload: CreateFieldRequest) => {
    if (editingField) {
      await updateField(editingField.id, payload)
      await refetchFields()
      toast.success(STRINGS.pages.farmer.fieldUpdatedToast)
    } else {
      await createField(payload)
      await refetchFields()
      toast.success(STRINGS.pages.farmer.fieldCreatedToast)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingField) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteField(deletingField.id)
      await refetchFields()
      toast.success(STRINGS.pages.farmer.fieldDeletedToast)
      setDeletingField(null)
    } catch (err) {
      setDeleteError(err)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {STRINGS.pages.farmer.fieldsTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.farmer.fieldsSubtitle}
          </p>
        </div>

        <Button type="button" onClick={openAddDialog} className="h-11 gap-1.5 sm:w-auto">
          <Plus className="size-4" aria-hidden="true" />
          <span>{STRINGS.pages.farmer.addFieldAction}</span>
        </Button>
      </div>

      {loading ? (
        <LoadingSpinner className="py-16" />
      ) : error ? (
        <ErrorMessage
          error={error}
          onRetry={() => void loadData()}
        />
      ) : visibleFields.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title={STRINGS.pages.farmer.fieldsEmptyTitle}
          description={STRINGS.pages.farmer.fieldsEmptyDescription}
          action={
            <Button type="button" onClick={openAddDialog} className="h-10 gap-1.5">
              <Plus className="size-4" aria-hidden="true" />
              <span>{STRINGS.pages.farmer.addFieldAction}</span>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {visibleFields.map((field) => {
            const villageName =
              villageNames.get(field.village_id) ?? `Village #${field.village_id}`
            return (
              <Card key={field.id} className="flex flex-col">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base font-semibold">
                      {field.name}
                    </CardTitle>
                    <Badge variant="secondary">
                      {getCropLabel(field.crop_type)}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="flex-1 space-y-1 text-sm text-muted-foreground">
                  <p className="font-medium text-foreground tabular-nums">
                    {field.area_acres} {STRINGS.pages.farmer.fieldAreaUnit}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{villageName}</span>
                  </p>
                </CardContent>

                <CardFooter className="gap-2 border-t pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEditDialog(field)}
                    className="h-9 flex-1 gap-1.5"
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                    <span>{STRINGS.common.edit}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDeleteError(null)
                      setDeletingField(field)
                    }}
                    className="h-9 flex-1 gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    <span>{STRINGS.common.delete}</span>
                  </Button>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}

      <FieldFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        initialField={editingField}
        villages={villages}
        onSubmit={handleSave}
      />

      <Dialog
        open={Boolean(deletingField)}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeletingField(null)
            setDeleteError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{STRINGS.pages.farmer.fieldDeleteTitle}</DialogTitle>
            <DialogDescription>
              {deletingField && (
                <>
                  <span className="font-medium text-foreground">{deletingField.name}</span>
                  {' — '}
                  {STRINGS.pages.farmer.fieldDeleteDescription}
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          {Boolean(deleteError) && <ErrorMessage error={deleteError} />}

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeletingField(null)}
              disabled={deleting}
              className="h-10"
            >
              {STRINGS.common.cancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmDelete()}
              disabled={deleting}
              className="h-10 gap-1.5"
            >
              {deleting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  {STRINGS.common.deleting}
                </>
              ) : (
                STRINGS.common.delete
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
