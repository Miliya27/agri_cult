import { Loader2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ErrorMessage } from '@/components/ErrorMessage'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { CROP_OPTIONS } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type { CreateFieldRequest, Field as FieldRecord, Village } from '@/types/api'

interface FieldFormErrors {
  name?: string
  villageId?: string
  areaAcres?: string
  cropType?: string
}

interface FieldFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialField: FieldRecord | null
  villages: Village[]
  onSubmit: (payload: CreateFieldRequest) => Promise<void>
}

function validateFieldForm(
  name: string,
  villageId: string,
  areaAcres: string,
  cropType: string,
): FieldFormErrors {
  const errors: FieldFormErrors = {}

  if (!name.trim()) {
    errors.name = STRINGS.pages.farmer.fieldValidationName
  }

  const parsedVillage = Number(villageId)
  if (!villageId || !Number.isInteger(parsedVillage) || parsedVillage <= 0) {
    errors.villageId = STRINGS.pages.farmer.fieldValidationVillage
  }

  const parsedArea = Number(areaAcres)
  if (!areaAcres.trim() || !Number.isFinite(parsedArea) || parsedArea <= 0) {
    errors.areaAcres = STRINGS.pages.farmer.fieldValidationArea
  }

  if (!cropType.trim()) {
    errors.cropType = STRINGS.pages.farmer.fieldValidationCrop
  }

  return errors
}

function FieldFormBody({
  initialField,
  villages,
  onSubmit,
  onClose,
}: {
  initialField: FieldRecord | null
  villages: Village[]
  onSubmit: (payload: CreateFieldRequest) => Promise<void>
  onClose: () => void
}) {
  const [name, setName] = useState(initialField?.name ?? '')
  const [villageId, setVillageId] = useState(
    initialField ? String(initialField.village_id) : '',
  )
  const [areaAcres, setAreaAcres] = useState(initialField?.area_acres ?? '')
  const [cropType, setCropType] = useState(initialField?.crop_type ?? '')
  const [errors, setErrors] = useState<FieldFormErrors>({})
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitError(null)

    const validationErrors = validateFieldForm(name, villageId, areaAcres, cropType)
    setErrors(validationErrors)
    if (Object.keys(validationErrors).length > 0) {
      return
    }

    setSubmitting(true)
    try {
      await onSubmit({
        name: name.trim(),
        village_id: Number(villageId),
        area_acres: Number(areaAcres).toFixed(2),
        crop_type: cropType,
      })
      onClose()
    } catch (err) {
      setSubmitError(err)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {Boolean(submitError) && (
        <ErrorMessage error={submitError} message={undefined} />
      )}

      <FieldGroup>
        <Field data-invalid={Boolean(errors.name)}>
          <FieldLabel htmlFor="field-name">
            {STRINGS.pages.farmer.fieldNameLabel}
          </FieldLabel>
          <Input
            id="field-name"
            type="text"
            placeholder={STRINGS.pages.farmer.fieldNamePlaceholder}
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }))
            }}
            aria-invalid={Boolean(errors.name)}
            disabled={submitting}
            className="h-11 text-base"
          />
          {errors.name && <FieldError>{errors.name}</FieldError>}
        </Field>

        <Field data-invalid={Boolean(errors.villageId)}>
          <FieldLabel htmlFor="field-village">
            {STRINGS.pages.farmer.fieldVillageLabel}
          </FieldLabel>
          <Select
            value={villageId}
            onValueChange={(value) => {
              setVillageId(value)
              if (errors.villageId) {
                setErrors((prev) => ({ ...prev, villageId: undefined }))
              }
            }}
            disabled={submitting}
          >
            <SelectTrigger
              id="field-village"
              aria-invalid={Boolean(errors.villageId)}
              className="h-11 w-full text-base"
            >
              <SelectValue placeholder={STRINGS.pages.farmer.fieldVillagePlaceholder} />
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

        <Field data-invalid={Boolean(errors.areaAcres)}>
          <FieldLabel htmlFor="field-area">
            {STRINGS.pages.farmer.fieldAreaLabel}
          </FieldLabel>
          <Input
            id="field-area"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            placeholder={STRINGS.pages.farmer.fieldAreaPlaceholder}
            value={areaAcres}
            onChange={(event) => {
              setAreaAcres(event.target.value)
              if (errors.areaAcres) {
                setErrors((prev) => ({ ...prev, areaAcres: undefined }))
              }
            }}
            aria-invalid={Boolean(errors.areaAcres)}
            disabled={submitting}
            className="h-11 text-base"
          />
          {errors.areaAcres && <FieldError>{errors.areaAcres}</FieldError>}
        </Field>

        <Field data-invalid={Boolean(errors.cropType)}>
          <FieldLabel htmlFor="field-crop">
            {STRINGS.pages.farmer.fieldCropLabel}
          </FieldLabel>
          <Select
            value={cropType}
            onValueChange={(value) => {
              setCropType(value)
              if (errors.cropType) {
                setErrors((prev) => ({ ...prev, cropType: undefined }))
              }
            }}
            disabled={submitting}
          >
            <SelectTrigger
              id="field-crop"
              aria-invalid={Boolean(errors.cropType)}
              className="h-11 w-full text-base"
            >
              <SelectValue placeholder={STRINGS.pages.farmer.fieldCropPlaceholder} />
            </SelectTrigger>
            <SelectContent>
              {CROP_OPTIONS.map((crop) => (
                <SelectItem key={crop.value} value={crop.value}>
                  {crop.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.cropType && <FieldError>{errors.cropType}</FieldError>}
        </Field>
      </FieldGroup>

      <DialogFooter className="gap-2 pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={submitting}
          className="h-10"
        >
          {STRINGS.common.cancel}
        </Button>
        <Button type="submit" disabled={submitting} className="h-10 gap-1.5">
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {STRINGS.common.saving}
            </>
          ) : (
            STRINGS.common.save
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function FieldFormDialog({
  open,
  onOpenChange,
  initialField,
  villages,
  onSubmit,
}: FieldFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {initialField
              ? STRINGS.pages.farmer.editFieldTitle
              : STRINGS.pages.farmer.addFieldTitle}
          </DialogTitle>
          <DialogDescription>
            {STRINGS.pages.farmer.fieldDialogDescription}
          </DialogDescription>
        </DialogHeader>

        {/* Key remount resets form state cleanly when switching between add/edit records. */}
        <FieldFormBody
          key={open ? (initialField?.id ?? 'new') : 'closed'}
          initialField={initialField}
          villages={villages}
          onSubmit={onSubmit}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
