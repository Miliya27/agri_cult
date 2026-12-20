import type { BillingUnit, DecimalString, IsoTimestamp } from '@/types/api'

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const IST_TIME_ZONE = 'Asia/Kolkata'

const DATE_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

const IST_DATE_KEY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export const CROP_OPTIONS = [
  { value: 'soybean', label: 'Soybean' },
  { value: 'wheat', label: 'Wheat' },
  { value: 'gram', label: 'Gram (Chana)' },
  { value: 'maize', label: 'Maize' },
  { value: 'onion', label: 'Onion' },
  { value: 'garlic', label: 'Garlic' },
  { value: 'potato', label: 'Potato' },
  { value: 'mustard', label: 'Mustard' },
  { value: 'other', label: 'Other' },
] as const

export function getCropLabel(cropType?: string | null): string {
  if (!cropType || !cropType.trim()) {
    return '—'
  }
  const match = CROP_OPTIONS.find((option) => option.value === cropType.toLowerCase())
  if (match) {
    return match.label
  }
  return cropType
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

export function formatInr(amount: DecimalString): string {
  const numeric = Number(amount)
  if (!Number.isFinite(numeric)) {
    return '₹0.00'
  }
  return INR_FORMATTER.format(numeric)
}

/**
 * Parses a decimal money string into exact integer paise (BigInt) without floating point.
 * Returns null for invalid or malformed inputs.
 */
export function parseMoneyToPaise(raw: DecimalString): bigint | null {
  const trimmed = raw.trim()
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed)
  if (!match) return null
  const sign = match[1] ? -1n : 1n
  const rupees = BigInt(match[2])
  const paisePart = (match[3] ?? '').padEnd(2, '0')
  return sign * (rupees * 100n + BigInt(paisePart))
}

/** Normalizes a valid positive decimal money input string to 2 decimal places without floating point. */
export function normalizeMoneyInput(raw: string): DecimalString | null {
  const paise = parseMoneyToPaise(raw)
  if (paise === null || paise <= 0n) return null
  const rupees = paise / 100n
  const rem = paise % 100n
  return `${rupees.toString()}.${rem.toString().padStart(2, '0')}`
}

/** Normalizes a valid non-negative decimal money input string (>= 0.00) without floating point. */
export function normalizeNonNegativeMoneyInput(raw: string): DecimalString | null {
  const paise = parseMoneyToPaise(raw)
  if (paise === null || paise < 0n) return null
  const rupees = paise / 100n
  const rem = paise % 100n
  return `${rupees.toString()}.${rem.toString().padStart(2, '0')}`
}

/** Sums decimal money strings in exact BigInt paise to avoid floating-point drift. */
export function sumDecimalStrings(values: DecimalString[]): DecimalString {
  const totalPaise = values.reduce((sum, raw) => sum + (parseMoneyToPaise(raw) ?? 0n), 0n)
  const negative = totalPaise < 0n
  const abs = negative ? -totalPaise : totalPaise
  const rupees = abs / 100n
  const paise = abs % 100n
  return `${negative ? '-' : ''}${rupees.toString()}.${paise.toString().padStart(2, '0')}`
}

/** Multiplies a decimal money rate by a quantity using integer paise. */
export function multiplyRateByQuantity(
  rate: DecimalString,
  quantity: DecimalString,
): DecimalString {
  const parsedRate = Number(rate)
  const parsedQuantity = Number(quantity)
  if (!Number.isFinite(parsedRate) || !Number.isFinite(parsedQuantity) || parsedQuantity < 0) {
    return '0.00'
  }
  const paise = Math.round(parsedRate * 100 * parsedQuantity)
  return (paise / 100).toFixed(2)
}

export function formatUnitShort(unit: BillingUnit): string {
  if (unit === 'hour') return 'hr'
  if (unit === 'acre') return 'acre'
  return 'day'
}

export function formatUnitPlural(unit: BillingUnit): string {
  if (unit === 'hour') return 'hours'
  if (unit === 'acre') return 'acres'
  return 'days'
}

export function formatRateWithUnit(rate: DecimalString, unit: BillingUnit): string {
  const parsed = Number(rate)
  const formatted = Number.isFinite(parsed)
    ? new Intl.NumberFormat('en-IN', {
        maximumFractionDigits: parsed % 1 === 0 ? 0 : 2,
      }).format(parsed)
    : rate
  return `Rs ${formatted} / ${formatUnitShort(unit)}`
}

export function formatDeposit(deposit: DecimalString): string {
  const parsed = Number(deposit)
  const formatted = Number.isFinite(parsed)
    ? new Intl.NumberFormat('en-IN', {
        maximumFractionDigits: parsed % 1 === 0 ? 0 : 2,
      }).format(parsed)
    : deposit
  return `Rs ${formatted} deposit`
}

export function formatDate(iso: IsoTimestamp): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  return DATE_FORMATTER.format(date)
}

export function formatDateTime(iso: IsoTimestamp): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  return `${DATE_TIME_FORMATTER.format(date)} IST`
}

/** Converts a datetime-local value (YYYY-MM-DDTHH:mm) interpreted as IST to a UTC ISO string. */
export function istDateTimeInputToUtcIso(value: string): IsoTimestamp {
  const trimmed = value.trim()
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2}))?$/.exec(trimmed)
  const parsed = match
    ? new Date(`${match[1]}:${match[2] ?? '00'}+05:30`)
    : new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) {
    return ''
  }
  return parsed.toISOString()
}

/** Returns YYYY-MM-DD in IST for date-range filtering. */
export function getIstDateKey(iso: IsoTimestamp): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso.slice(0, 10)
  }
  return IST_DATE_KEY_FORMATTER.format(date)
}

/** Returns today's YYYY-MM-DD in IST. */
export function getIstTodayDateKey(): string {
  return IST_DATE_KEY_FORMATTER.format(new Date())
}

export function getGreetingPrefix(date = new Date()): 'morning' | 'afternoon' | 'evening' {
  const hour = date.getHours()
  if (hour < 12) return 'morning'
  if (hour < 17) return 'afternoon'
  return 'evening'
}

export function isToday(iso?: IsoTimestamp | null): boolean {
  if (!iso) return false
  const target = new Date(iso)
  if (Number.isNaN(target.getTime())) return false
  return getIstDateKey(iso) === getIstTodayDateKey()
}

export function formatTime(iso: IsoTimestamp): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

export function formatElapsed(startedAt: IsoTimestamp, nowMs: number): string {
  const startMs = Date.parse(startedAt)
  if (Number.isNaN(startMs)) return '00:00:00'
  const totalSeconds = Math.max(0, Math.floor((nowMs - startMs) / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':')
}

export function buildMapsUrl(
  latitude?: DecimalString | null,
  longitude?: DecimalString | null,
  villageName?: string | null,
): string | null {
  const lat = latitude !== null && latitude !== undefined ? Number(latitude) : Number.NaN
  const lng = longitude !== null && longitude !== undefined ? Number(longitude) : Number.NaN
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
  }
  if (villageName && villageName.trim().length > 0) {
    const query = `${villageName.trim()}, Indore, Madhya Pradesh`
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
  }
  return null
}
