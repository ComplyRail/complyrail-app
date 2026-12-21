/**
 * Maximum byte lengths for free-text fields. These mirror the constants in
 * contracts/complyrail/src/lib.rs (MAX_*_LEN); the contract is the source of
 * truth, this module only lets the dashboard reject input before signing.
 */
/** Mirrors `MIN_PAYMENT_TTL` / `MAX_PAYMENT_TTL` in the contract (1 hour – 90 days). */
export const MIN_PAYMENT_TTL = 60 * 60
export const MAX_PAYMENT_TTL = 90 * 24 * 60 * 60

/** Returns an error message when `seconds` is outside the contract's TTL bounds. */
export function ttlError(seconds: number): string | null {
  if (!Number.isFinite(seconds) || !Number.isInteger(seconds)) return 'TTL must be a whole number of seconds.'
  if (seconds < MIN_PAYMENT_TTL) return `TTL must be at least ${MIN_PAYMENT_TTL} seconds (1 hour).`
  if (seconds > MAX_PAYMENT_TTL) return `TTL must be at most ${MAX_PAYMENT_TTL} seconds (90 days).`
  return null
}

export const FIELD_LIMITS = {
  name: 128,
  jurisdiction: 8,
  ivmsVersion: 32,
  reason: 256,
} as const

/** On-chain length is measured in UTF-8 bytes, not characters. */
export function byteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

/** Returns an error message if `value` exceeds `max` bytes, otherwise null. */
export function lengthError(label: string, value: string, max: number): string | null {
  return byteLength(value) > max ? `${label} must be at most ${max} bytes` : null
}
