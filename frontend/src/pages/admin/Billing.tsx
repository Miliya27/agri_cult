import { Eye, Loader2, Plus, Receipt, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { listInvoices } from '@/api/billing'
import { recordPayment } from '@/api/payments'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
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
import { formatDate, formatInr } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type { Invoice, InvoiceStatus, PaymentMethod } from '@/types/api'

const PAGE_SIZE = 10
const INVOICE_STATUSES: InvoiceStatus[] = ['unpaid', 'partial', 'paid']

function RecordPaymentBody({
  invoice,
  onRecorded,
  onClose,
}: {
  invoice: Invoice
  onRecorded: () => Promise<void>
  onClose: () => void
}) {
  const [amount, setAmount] = useState(invoice.balance)
  const [method, setMethod] = useState<PaymentMethod>('upi')
  const [reference, setReference] = useState('')
  const [amountError, setAmountError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const parsed = Number(amount)
    if (!amount.trim() || !Number.isFinite(parsed) || parsed <= 0) {
      setAmountError(STRINGS.pages.admin.billingAmountError)
      return
    }
    setAmountError(null)
    setSubmitError(null)
    setSubmitting(true)
    try {
      await recordPayment(invoice.id, {
        amount: parsed.toFixed(2),
        method,
        reference: reference.trim() || null,
      })
      await onRecorded()
      toast.success(STRINGS.pages.admin.billingPaymentSavedToast)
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

      <p className="text-sm text-muted-foreground">
        {STRINGS.pages.farmer.duesBalanceLabel}:{' '}
        <span className="font-semibold tabular-nums text-foreground">
          {formatInr(invoice.balance)}
        </span>
      </p>

      <FieldGroup>
        <Field data-invalid={Boolean(amountError)}>
          <FieldLabel htmlFor="payment-amount">
            {STRINGS.pages.admin.billingAmountLabel}
          </FieldLabel>
          <Input
            id="payment-amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value)
              if (amountError) setAmountError(null)
            }}
            disabled={submitting}
            className="h-10 tabular-nums"
          />
          {amountError && <FieldError>{amountError}</FieldError>}
        </Field>

        <Field>
          <FieldLabel htmlFor="payment-method">
            {STRINGS.pages.admin.billingMethodLabel}
          </FieldLabel>
          <Select
            value={method}
            onValueChange={(value) => setMethod(value as PaymentMethod)}
            disabled={submitting}
          >
            <SelectTrigger id="payment-method" className="h-10 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="upi">{STRINGS.pages.farmer.paymentMethodUpi}</SelectItem>
              <SelectItem value="cash">{STRINGS.pages.farmer.paymentMethodCash}</SelectItem>
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor="payment-ref">
            {STRINGS.pages.admin.billingReferenceLabel}
          </FieldLabel>
          <Input
            id="payment-ref"
            placeholder={STRINGS.pages.admin.billingReferencePlaceholder}
            value={reference}
            onChange={(event) => setReference(event.target.value)}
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
          <span>{submitting ? STRINGS.common.saving : STRINGS.pages.admin.billingRecordPayment}</span>
        </Button>
      </DialogFooter>
    </form>
  )
}

function InvoiceDetailDrawer({
  invoice,
  onClose,
  onRecordPayment,
}: {
  invoice: Invoice | null
  onClose: () => void
  onRecordPayment: () => void
}) {
  useEffect(() => {
    if (!invoice) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [invoice, onClose])

  if (!invoice) return null

  const payments = invoice.payments ?? []

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={STRINGS.pages.admin.billingDetailTitle}
    >
      <div className="fixed inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-50 flex h-full w-full max-w-md flex-col border-l border-border bg-card text-card-foreground">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Invoice #{invoice.id}</p>
            <h2 className="truncate text-lg font-semibold text-foreground">
              {invoice.farmer_name ?? `Farmer #${invoice.farmer_id}`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={invoice.status} />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label={STRINGS.common.closeMenu}
              className="size-9"
            >
              <X className="size-5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm">
          <dl className="divide-y divide-border">
            <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
              <dt className="text-muted-foreground">Source</dt>
              <dd className="font-medium text-foreground">
                {invoice.booking_id
                  ? `${STRINGS.pages.admin.billingSourceBooking}${invoice.booking_id}`
                  : invoice.tool_rental_id
                    ? `${STRINGS.pages.admin.billingSourceTool}${invoice.tool_rental_id}`
                    : '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="text-muted-foreground">Quantity × Rate</dt>
              <dd className="tabular-nums text-foreground">
                {invoice.quantity} {invoice.unit} × {formatInr(invoice.rate)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="text-muted-foreground">
                {STRINGS.pages.admin.billingSubtotalLabel}
              </dt>
              <dd className="tabular-nums text-foreground">{formatInr(invoice.subtotal)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="text-muted-foreground">
                {STRINGS.pages.admin.billingDiscountLabel}
              </dt>
              <dd className="tabular-nums text-foreground">-{formatInr(invoice.discount)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="text-muted-foreground">
                {STRINGS.pages.admin.billingExtraLabel}
              </dt>
              <dd className="tabular-nums text-foreground">
                {formatInr(invoice.extra_charges)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5 font-semibold">
              <dt className="text-foreground">{STRINGS.pages.farmer.duesTotalLabel}</dt>
              <dd className="tabular-nums text-foreground">{formatInr(invoice.total)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="text-muted-foreground">{STRINGS.pages.farmer.duesPaidLabel}</dt>
              <dd className="tabular-nums text-primary">{formatInr(invoice.paid)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2 font-semibold">
              <dt className="text-foreground">{STRINGS.pages.farmer.duesBalanceLabel}</dt>
              <dd className="tabular-nums text-foreground">{formatInr(invoice.balance)}</dd>
            </div>
          </dl>

          <p className="text-xs text-muted-foreground">
            {STRINGS.pages.farmer.duesNoGstNote}
          </p>

          <section className="space-y-2">
            <h3 className="font-semibold text-foreground">
              {STRINGS.pages.farmer.duesPaymentsHeading} ({payments.length})
            </h3>
            {payments.length === 0 ? (
              <p className="text-muted-foreground">{STRINGS.pages.admin.billingNoPayments}</p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border">
                {payments.map((payment) => (
                  <li
                    key={payment.id}
                    className="flex items-center justify-between gap-2 px-3 py-2.5"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {payment.method === 'upi'
                          ? STRINGS.pages.farmer.paymentMethodUpi
                          : STRINGS.pages.farmer.paymentMethodCash}
                        {payment.reference ? ` · ${payment.reference}` : ''}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(payment.paid_at)}
                      </p>
                    </div>
                    <span className="font-semibold tabular-nums text-foreground">
                      {formatInr(payment.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {invoice.status !== 'paid' && (
          <div className="border-t border-border p-4">
            <Button type="button" onClick={onRecordPayment} className="h-10 w-full gap-1.5">
              <Plus className="size-4" aria-hidden="true" />
              <span>{STRINGS.pages.admin.billingRecordPayment}</span>
            </Button>
          </div>
        )}
      </aside>
    </div>
  )
}

export function AdminBilling() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false)

  const refetchInvoices = useCallback(async () => {
    const response = await listInvoices({ limit: 200 })
    setInvoices(response.items)
  }, [])

  const loadInvoices = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await listInvoices({ limit: 200 })
      setInvoices(response.items)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    listInvoices({ limit: 200 })
      .then((response) => {
        if (!cancelled) setInvoices(response.items)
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

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return invoices
    return invoices.filter((invoice) => invoice.status === statusFilter)
  }, [invoices, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  )

  const selectedInvoice = useMemo(
    () => invoices.find((item) => item.id === selectedId) ?? null,
    [invoices, selectedId],
  )

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {STRINGS.pages.admin.billingTitle}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {STRINGS.pages.admin.billingSubtitle}
        </p>
      </div>

      <Select
        value={statusFilter}
        onValueChange={(value) => {
          setStatusFilter(value as 'all' | InvoiceStatus)
          setPage(1)
        }}
      >
        <SelectTrigger className="h-9 w-44">
          <SelectValue placeholder={STRINGS.pages.admin.allStatuses} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{STRINGS.pages.admin.allStatuses}</SelectItem>
          {INVOICE_STATUSES.map((status) => (
            <SelectItem key={status} value={status}>
              {STRINGS.statuses[status]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <LoadingSpinner className="py-12" />
          ) : error ? (
            <ErrorMessage error={error} onRetry={() => void loadInvoices()} />
          ) : paginated.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title={STRINGS.pages.admin.billingEmptyTitle}
              description={STRINGS.pages.admin.billingEmptyDescription}
              className="py-10"
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{STRINGS.pages.admin.pendingColId}</TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColFarmer}</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.farmer.duesTotalLabel}
                    </TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.farmer.duesPaidLabel}
                    </TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.farmer.duesBalanceLabel}
                    </TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColStatus}</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.pendingColAction}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginated.map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell className="tabular-nums text-muted-foreground">
                        #{invoice.id}
                      </TableCell>
                      <TableCell className="font-medium">
                        {invoice.farmer_name ?? `Farmer #${invoice.farmer_id}`}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatInr(invoice.total)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-primary">
                        {formatInr(invoice.paid)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatInr(invoice.balance)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={invoice.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedId(invoice.id)}
                          className="h-8 gap-1"
                        >
                          <Eye className="size-3.5" aria-hidden="true" />
                          <span>{STRINGS.pages.admin.farmerViewDetails}</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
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

      <InvoiceDetailDrawer
        invoice={selectedInvoice}
        onClose={() => setSelectedId(null)}
        onRecordPayment={() => setPaymentDialogOpen(true)}
      />

      <Dialog open={paymentDialogOpen} onOpenChange={setPaymentDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{STRINGS.pages.admin.billingRecordPaymentTitle}</DialogTitle>
            <DialogDescription>
              {selectedInvoice ? `Invoice #${selectedInvoice.id}` : ''}
            </DialogDescription>
          </DialogHeader>
          {selectedInvoice && (
            <RecordPaymentBody
              key={paymentDialogOpen ? `${selectedInvoice.id}-${selectedInvoice.balance}` : 'closed'}
              invoice={selectedInvoice}
              onRecorded={refetchInvoices}
              onClose={() => setPaymentDialogOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
