import { describe, expect, it } from 'vitest'
import {
  formatDateTime,
  formatInr,
  istDateTimeInputToUtcIso,
  multiplyRateByQuantity,
  normalizeMoneyInput,
  normalizeNonNegativeMoneyInput,
  sumDecimalStrings,
} from '@/lib/format'

describe('Booking cost estimate & money formatting', () => {
  it('calculates exact cost estimates for all machine rates', () => {
    // Tractor+Rotavator Rs 1000/hr
    expect(multiplyRateByQuantity('1000.00', '2.50')).toBe('2500.00')
    // Seed Drill Rs 900/acre * 4.50 acres = 4050.00
    expect(multiplyRateByQuantity('900.00', '4.50')).toBe('4050.00')
    // Combine Harvester Rs 2000/acre
    expect(multiplyRateByQuantity('2000.00', '3.25')).toBe('6500.00')
    // Small Tools Rs 300/day
    expect(multiplyRateByQuantity('300.00', '2')).toBe('600.00')
    // Straw Reaper Rs 700/acre (assumed)
    expect(multiplyRateByQuantity('700.00', '4')).toBe('2800.00')
  })

  it('formats INR money strings without floating point drift', () => {
    expect(formatInr('4050.00')).toContain('4,050.00')
    expect(formatInr('184500.00')).toContain('1,84,500.00')
    expect(sumDecimalStrings(['0.10', '0.20'])).toBe('0.30')
    expect(sumDecimalStrings(['1000.00', '2325.00', '0.00'])).toBe('3325.00')
  })

  it('validates and normalizes decimal money input strings', () => {
    expect(normalizeMoneyInput('1000')).toBe('1000.00')
    expect(normalizeMoneyInput('2325.5')).toBe('2325.50')
    expect(normalizeMoneyInput('0')).toBeNull()
    expect(normalizeMoneyInput('-5.00')).toBeNull()
    expect(normalizeNonNegativeMoneyInput('0')).toBe('0.00')
    expect(normalizeNonNegativeMoneyInput('-1')).toBeNull()
  })

  it('converts IST datetime input to UTC ISO and displays UTC in IST', () => {
    expect(istDateTimeInputToUtcIso('2026-12-21T09:00')).toBe('2026-12-21T03:30:00.000Z')
    expect(formatDateTime('2026-12-21T03:30:00Z')).toContain('9:00 am IST')
  })
})
