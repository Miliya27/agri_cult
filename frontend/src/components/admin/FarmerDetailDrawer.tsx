import { MapPin, Phone, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { listInvoices } from '@/api/billing'
import { listBookings } from '@/api/bookings'
import { listFields } from '@/api/fields'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDateTime, formatInr, getCropLabel, sumDecimalStrings } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type { Booking, Farmer, Field, Invoice } from '@/types/api'

interface FarmerDetailDrawerProps {
  farmer: Farmer | null
  villageName?: string
  onClose: () => void
}

function DrawerBody({ farmer, villageName }: { farmer: Farmer; villageName?: string }) {
  const [fields, setFields] = useState<Field[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const loadDetails = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [fieldsRes, bookingsRes, invoicesRes] = await Promise.all([
        listFields({ limit: 100 }),
        listBookings({ limit: 100 }),
        listInvoices({ farmer_id: farmer.id, limit: 100 }),
      ])
      setFields(fieldsRes.items.filter((item) => item.farmer_id === farmer.id))
      setBookings(bookingsRes.items.filter((item) => item.farmer_id === farmer.id))
      setInvoices(invoicesRes.items)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [farmer.id])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      listFields({ limit: 100 }),
      listBookings({ limit: 100 }),
      listInvoices({ farmer_id: farmer.id, limit: 100 }),
    ])
      .then(([fieldsRes, bookingsRes, invoicesRes]) => {
        if (!cancelled) {
          setFields(fieldsRes.items.filter((item) => item.farmer_id === farmer.id))
          setBookings(bookingsRes.items.filter((item) => item.farmer_id === farmer.id))
          setInvoices(invoicesRes.items)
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
  }, [farmer.id])

  const totalDue = useMemo(
    () =>
      sumDecimalStrings(
        invoices
          .filter((invoice) => invoice.status !== 'paid')
          .map((invoice) => invoice.balance),
      ),
    [invoices],
  )

  return (
    <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
      <div className="space-y-1.5 text-sm text-muted-foreground">
        <p className="flex items-center gap-2 text-foreground">
          <Phone className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="tabular-nums">{farmer.phone}</span>
        </p>
        <p className="flex items-center gap-2">
          <MapPin className="size-4" aria-hidden="true" />
          <span>{villageName ?? `Village #${farmer.village_id}`}</span>
        </p>
        {farmer.address_note && <p>{farmer.address_note}</p>}
      </div>

      {loading ? (
        <LoadingSpinner className="py-10" />
      ) : error ? (
        <ErrorMessage error={error} onRetry={() => void loadDetails()} />
      ) : (
        <>
          {/* Dues */}
          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                {STRINGS.pages.admin.farmerDetailDues}
              </h3>
              <span className="text-base font-semibold tabular-nums text-foreground">
                {formatInr(totalDue)}
              </span>
            </div>
            {invoices.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {STRINGS.pages.admin.farmerNoInvoices}
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border">
                {invoices.map((invoice) => (
                  <li
                    key={invoice.id}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">
                        #{invoice.id} · {invoice.machine_type_name ?? 'Invoice'}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatInr(invoice.balance)} / {formatInr(invoice.total)}
                      </p>
                    </div>
                    <StatusBadge status={invoice.status} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Fields */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-foreground">
              {STRINGS.pages.admin.farmerDetailFields} ({fields.length})
            </h3>
            {fields.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {STRINGS.pages.admin.farmerNoFields}
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border">
                {fields.map((field) => (
                  <li
                    key={field.id}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">{field.name}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {field.area_acres} acres
                      </p>
                    </div>
                    <Badge variant="secondary">{getCropLabel(field.crop_type)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Bookings */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-foreground">
              {STRINGS.pages.admin.farmerDetailBookings} ({bookings.length})
            </h3>
            {bookings.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {STRINGS.pages.admin.farmerNoBookings}
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border">
                {bookings.map((booking) => (
                  <li
                    key={booking.id}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">
                        #{booking.id} · {booking.machine_type}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(booking.requested_start)} ·{' '}
                        {formatInr(booking.estimated_cost)}
                      </p>
                    </div>
                    <StatusBadge status={booking.status} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}

export function FarmerDetailDrawer({
  farmer,
  villageName,
  onClose,
}: FarmerDetailDrawerProps) {
  useEffect(() => {
    if (!farmer) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [farmer, onClose])

  if (!farmer) return null

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={STRINGS.pages.admin.farmerDetailTitle}
    >
      <div
        className="fixed inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-50 flex h-full w-full max-w-md flex-col border-l border-border bg-card text-card-foreground">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">
              {STRINGS.pages.admin.farmerDetailTitle}
            </p>
            <h2 className="truncate text-lg font-semibold text-foreground">
              {farmer.name}
            </h2>
          </div>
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

        <DrawerBody key={farmer.id} farmer={farmer} villageName={villageName} />
      </aside>
    </div>
  )
}
