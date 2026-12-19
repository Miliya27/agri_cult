import { Loader2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { isNetworkError } from '@/api/client'
import { reportBreakdown } from '@/api/maintenance'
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
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { STRINGS } from '@/lib/strings'

interface ReportBreakdownDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  machineId: number
  machineName?: string
  defaultEngineHours?: string | null
}

function BreakdownFormBody({
  machineId,
  defaultEngineHours,
  onClose,
}: {
  machineId: number
  defaultEngineHours?: string | null
  onClose: () => void
}) {
  const [description, setDescription] = useState('')
  const [engineHours, setEngineHours] = useState(defaultEngineHours ?? '')
  const [issueError, setIssueError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  const submitReport = async () => {
    const trimmed = description.trim()
    if (!trimmed) {
      setIssueError(STRINGS.pages.operator.breakdownIssueError)
      return
    }
    setIssueError(null)
    setSubmitError(null)
    setSubmitting(true)
    try {
      await reportBreakdown({
        machine_id: machineId,
        description: trimmed,
        engine_hours_at: engineHours.trim() ? engineHours.trim() : null,
      })
      toast.success(STRINGS.pages.operator.breakdownSuccessToast)
      onClose()
    } catch (err) {
      setSubmitError(err)
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void submitReport()
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {Boolean(submitError) && (
        <ErrorMessage
          error={submitError}
          message={
            isNetworkError(submitError)
              ? STRINGS.pages.operator.offlineRetryError
              : undefined
          }
          onRetry={() => void submitReport()}
        />
      )}

      <FieldGroup>
        <Field data-invalid={Boolean(issueError)}>
          <FieldLabel htmlFor="breakdown-issue">
            {STRINGS.pages.operator.breakdownIssueLabel}
          </FieldLabel>
          <textarea
            id="breakdown-issue"
            rows={4}
            placeholder={STRINGS.pages.operator.breakdownIssuePlaceholder}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value)
              if (issueError) setIssueError(null)
            }}
            aria-invalid={Boolean(issueError)}
            disabled={submitting}
            className="w-full rounded-md border border-input bg-transparent px-3 py-2.5 text-base shadow-xs placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          {issueError && <FieldError>{issueError}</FieldError>}
        </Field>

        <Field>
          <FieldLabel htmlFor="breakdown-hours">
            {STRINGS.pages.operator.breakdownHoursLabel}
          </FieldLabel>
          <Input
            id="breakdown-hours"
            type="text"
            inputMode="decimal"
            placeholder={STRINGS.pages.operator.breakdownHoursPlaceholder}
            value={engineHours}
            onChange={(event) => setEngineHours(event.target.value)}
            disabled={submitting}
            className="h-12 text-lg tabular-nums"
          />
        </Field>
      </FieldGroup>

      <DialogFooter className="gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={submitting}
          className="h-11"
        >
          {STRINGS.common.cancel}
        </Button>
        <Button
          type="submit"
          variant="destructive"
          disabled={submitting}
          className="h-11 gap-2"
        >
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>{STRINGS.pages.operator.breakdownSubmittingAction}</span>
            </>
          ) : (
            <span>{STRINGS.pages.operator.breakdownSubmitAction}</span>
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ReportBreakdownDialog({
  open,
  onOpenChange,
  machineId,
  machineName,
  defaultEngineHours,
}: ReportBreakdownDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{STRINGS.pages.operator.breakdownTitle}</DialogTitle>
          <DialogDescription>
            {machineName ? `${machineName} — ` : ''}
            {STRINGS.pages.operator.breakdownDescription}
          </DialogDescription>
        </DialogHeader>

        <BreakdownFormBody
          key={open ? machineId : 'closed'}
          machineId={machineId}
          defaultEngineHours={defaultEngineHours}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
