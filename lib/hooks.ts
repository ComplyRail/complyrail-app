'use client'

import { useCallback, useContext, useEffect, useState } from 'react'
import * as api from './contract'
import type { PaymentPage } from './contract'
import { ASSETS, AssetOption, config, isContractConfigured, verifyAssetContracts } from './config'
import { RoleContext } from './role-context'
import type { Role } from './types'
import type { AuditEvent, PaymentRecord, ThresholdRow, VaspEntry } from './types'

interface AsyncState<T> {
  data: T
  loading: boolean
  error: string | null
  reload: () => void
}

/**
 * Query invalidation, keyed by query name.
 *
 * Every `useContractQuery` subscribes to its own key, so a write can refresh
 * every mounted copy of the affected data — including components that are not
 * the one that performed the write. Without this, a detail view would reload
 * only itself and the payments list and its stat cards would stay stale until
 * the user navigated or refreshed.
 */
type QueryListener = () => void

const queryListeners = new Map<string, Set<QueryListener>>()

/** Keys used by the payment queries; shared so writes and hooks cannot drift. */
export const PAYMENTS_QUERY_KEY = 'payments'

export function paymentQueryKey(paymentId: string): string {
  return `payment:${paymentId}`
}

/** Refetch every mounted query whose key is listed. Unknown keys are ignored. */
export function invalidateQueries(...keys: string[]): void {
  for (const key of keys) {
    const listeners = queryListeners.get(key)
    if (!listeners) continue
    // Copy first: a listener that unmounts while we iterate must not break the loop.
    for (const listener of [...listeners]) listener()
  }
}

/** Refresh every list and detail view a payment write affects. */
export function invalidatePaymentQueries(paymentId: string): void {
  invalidateQueries(PAYMENTS_QUERY_KEY, paymentQueryKey(paymentId))
}

function subscribeToQuery(key: string, listener: QueryListener): () => void {
  const listeners = queryListeners.get(key) ?? new Set<QueryListener>()
  listeners.add(listener)
  queryListeners.set(key, listeners)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) queryListeners.delete(key)
  }
}

/** Runs `fn` on mount and whenever `key` changes; exposes `reload` after writes. */
function useContractQuery<T>(fn: () => Promise<T>, initial: T, key: string, enabled = true): AsyncState<T> {
  const [data, setData] = useState<T>(initial)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  // A write elsewhere invalidates this query by name; refetch in place.
  useEffect(() => subscribeToQuery(key, () => setTick(t => t + 1)), [key])

  useEffect(() => {
    let cancelled = false
    if (!isContractConfigured || !enabled) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    fn()
      .then(d => !cancelled && setData(d))
      .catch(e => !cancelled && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick, enabled])

  const reload = useCallback(() => setTick(t => t + 1), [])
  return { data, loading, error, reload }
}

const LEDGER_POLL_MS = 60_000

export interface LedgerClock {
  /** Current time in unix seconds, based on the latest ledger when available */
  now: number
  /** 'browser' means RPC was unavailable and the browser clock is in use */
  source: 'ledger' | 'browser'
  loading: boolean
}

/**
 * Current time from the Stellar ledger, used for all expiry comparisons. Syncs
 * with RPC on mount and every minute, and keeps the offset in between. If RPC
 * fails, falls back to the browser clock and reports `source: 'browser'`.
 */
export function useLedgerClock(): LedgerClock {
  const [offset, setOffset] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const sync = () => {
      const requestStartedAt = Date.now() / 1000
      api
        .getLedgerTime()
        .then(t => {
          const responseEndedAt = Date.now() / 1000
          return !cancelled && setOffset(t - (requestStartedAt + responseEndedAt) / 2)
        })
        .catch(() => !cancelled && setOffset(null))
        .finally(() => !cancelled && setLoading(false))
    }
    sync()
    const id = setInterval(sync, LEDGER_POLL_MS)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [])

  return {
    now: Date.now() / 1000 + (offset ?? 0),
    source: offset === null ? 'browser' : 'ledger',
    loading,
  }
}

/**
 * Verifies each configured asset contract exists on-chain once at startup.
 * Returns a snapshot of the ASSETS array with `available` set for each entry.
 * An asset with `available = false` should be hidden or disabled in the UI.
 */
export function useAssets(): { assets: AssetOption[]; loading: boolean } {
  const [assets, setAssets] = useState<AssetOption[]>(ASSETS)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isContractConfigured) {
      setLoading(false)
      return
    }
    verifyAssetContracts(config.rpcUrl, config.networkPassphrase)
      .finally(() => {
        // Re-snapshot the mutated ASSETS array so React re-renders.
        setAssets([...ASSETS])
        setLoading(false)
      })
  }, [])

  return { assets, loading }
}

/**
 * On-chain allowlist status (`is_asset_allowed`) for every configured asset.
 * `allowed` is null while loading or when the read failed.
 */
export function useAssetAllowlist(): { allowed: Record<string, boolean | null>; loading: boolean; reload: () => void } {
  const q = useContractQuery<Record<string, boolean | null>>(
    async () => {
      const entries = await Promise.all(
        ASSETS.map(async a => {
          try {
            return [a.contractId, await api.isAssetAllowed(a.contractId)] as const
          } catch {
            return [a.contractId, null] as const
          }
        }),
      )
      return Object.fromEntries(entries)
    },
    {},
    'asset-allowlist',
  )
  return { allowed: q.data, loading: q.loading, reload: q.reload }
}

export function useVasps() {
  const q = useContractQuery<VaspEntry[]>(api.listVasps, [], 'vasps')
  return { vasps: q.data, loading: q.loading, error: q.error, reload: q.reload }
}

export function useVasp(address: string) {
  const q = useContractQuery<VaspEntry | null>(
    () => (address ? api.getVasp(address) : Promise.resolve(null)),
    null,
    `vasp:${address}`,
  )
  return { vasp: q.data, loading: q.loading, error: q.error, reload: q.reload }
}

const EMPTY_PAGE: PaymentPage = { payments: [], nextCursor: 0, total: 0 }

/** Newest-first payments, loaded one page at a time via `loadMore`. */
export function usePayments() {
  const first = useContractQuery<PaymentPage>(() => api.listPaymentsPage(), EMPTY_PAGE, PAYMENTS_QUERY_KEY)
  const [more, setMore] = useState<PaymentRecord[]>([])
  const [cursor, setCursor] = useState<number | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState<string | null>(null)

  // A reload replaces the first page, so drop anything loaded after it.
  useEffect(() => {
    setMore([])
    setCursor(null)
    setMoreError(null)
  }, [first.data])

  const nextCursor = cursor ?? first.data.nextCursor

  const loadMore = useCallback(async () => {
    setLoadingMore(true)
    setMoreError(null)
    try {
      const page = await api.listPaymentsPage(nextCursor)
      setMore(m => [...m, ...page.payments])
      setCursor(page.nextCursor)
    } catch (e) {
      setMoreError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoadingMore(false)
    }
  }, [nextCursor])

  return {
    payments: [...first.data.payments, ...more],
    total: first.data.total ?? 0,
    hasMore: nextCursor > 0,
    loadMore,
    loadingMore,
    moreError,
    loading: first.loading,
    error: first.error,
    reload: first.reload,
  }
}

/** Pending payments in submission order, loaded one page at a time via `loadMore`. */
export function usePendingPayments() {
  const [payments, setPayments] = useState<PaymentRecord[]>([])
  const [nextStart, setNextStart] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => subscribeToQuery(PAYMENTS_QUERY_KEY, () => setTick(t => t + 1)), [])

  useEffect(() => {
    let cancelled = false
    if (!isContractConfigured) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    api.listPendingPaymentsPage(0)
      .then(page => {
        if (cancelled) return
        setPayments(page.payments)
        setNextStart(page.nextStart)
        setHasMore(page.hasMore)
      })
      .catch(e => !cancelled && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [tick])

  const loadMore = useCallback(async () => {
    setLoadingMore(true)
    setMoreError(null)
    try {
      const page = await api.listPendingPaymentsPage(nextStart)
      setPayments(prev => [...prev, ...page.payments])
      setNextStart(page.nextStart)
      setHasMore(page.hasMore)
    } catch (e) {
      setMoreError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoadingMore(false)
    }
  }, [nextStart])

  const reload = useCallback(() => setTick(t => t + 1), [])

  return { payments, hasMore, loadMore, loadingMore, moreError, loading, error, reload }
}

export function usePayment(paymentId: string) {
  const q = useContractQuery<PaymentRecord | null>(
    () => api.getPayment(paymentId),
    null,
    paymentQueryKey(paymentId),
  )
  return { payment: q.data, loading: q.loading, error: q.error, reload: q.reload }
}

export function useThresholds() {
  const q = useContractQuery<ThresholdRow[]>(api.listThresholds, [], 'thresholds')
  return { thresholds: q.data, loading: q.loading, error: q.error, reload: q.reload }
}

/** Threshold for one asset/jurisdiction pair; `null` until it is known. */
export function useThreshold(asset: string, jurisdiction?: string) {
  const ready = !!asset && !!jurisdiction
  const q = useContractQuery<bigint | null>(
    () => (ready ? api.getThreshold(asset, jurisdiction) : Promise.resolve(null)),
    null,
    `threshold:${asset}:${jurisdiction ?? ''}`,
    ready,
  )
  return { threshold: q.data, loading: q.loading, error: q.error }
}

/** Minimum payment amount for one asset; `null` until it is known. */
export function useMinAmount(asset: string) {
  const ready = !!asset
  const q = useContractQuery<bigint | null>(
    () => (ready ? api.getMinAmount(asset) : Promise.resolve(null)),
    null,
    `min-amount:${asset}`,
    ready,
  )
  return { minAmount: q.data, loading: q.loading, error: q.error }
}

export function useAuditEvents() {
  const q = useContractQuery<api.AuditEventsResult>(
    async () => {
      const response = await fetch('/api/audit', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(
          result && typeof result === 'object' && 'error' in result
            ? String(result.error)
            : `Audit index request failed (${response.status})`,
        )
      }
      return result as api.AuditEventsResult
    },
    { events: [], truncated: false, window: { startLedger: 0, latestLedger: 0, since: 0, fallback: false } },
    'events',
  )
  return {
    events: q.data.events,
    truncated: q.data.truncated,
    window: q.data.window,
    loading: q.loading,
    error: q.error,
    reload: q.reload,
  }
}

export function useThresholdAdmin(address?: string) {
  const q = useContractQuery<boolean>(
    async () => !!address && (await api.getThresholdAdmin()) === address,
    false,
    `threshold-admin:${address ?? ''}`,
  )
  return { isThresholdAdmin: q.data, loading: q.loading }
}

export function useAdmin() {
  const q = useContractQuery<string | null>(api.getAdmin, null, 'admin')
  return { admin: q.data, loading: q.loading, error: q.error, reload: q.reload }
}

/** On-chain pause flag; shared key so a pause write refreshes every banner. */
export function usePaused() {
  const q = useContractQuery<boolean>(api.getPaused, false, 'paused')
  return { paused: q.data, loading: q.loading, error: q.error, reload: q.reload }
}

export function usePendingAdmin() {
  const q = useContractQuery<string | null>(api.getPendingAdmin, null, 'pending-admin')
  return { pendingAdmin: q.data, loading: q.loading, error: q.error, reload: q.reload }
}

/** Role of a wallet, derived from on-chain state. */
const roleCache = new Map<string, Role>()
const roleRequests = new Map<string, Promise<Role>>()

export function clearRoleCache(address?: string) {
  if (address) roleCache.delete(address)
  else roleCache.clear()
}

export async function fetchRole(address?: string): Promise<Role> {
  if (!address) return 'viewer'
  const cached = roleCache.get(address)
  if (cached) return cached
  const pending = roleRequests.get(address)
  if (pending) return pending
  const request = (async () => {
    const [admin, vasp] = await Promise.all([api.getAdmin(), api.getVasp(address)])
    let role: Role
    if (admin === address) role = 'admin'
    else if (!vasp) role = 'viewer'
    else role = (await api.isVaspActive(address)) ? 'vasp' : 'inactive-vasp'
    roleCache.set(address, role)
    return role
  })()
  roleRequests.set(address, request)
  try {
    return await request
  } finally {
    roleRequests.delete(address)
  }
}

/**
 * Role of the connected wallet, derived from on-chain state. Uses the role
 * shared by RoleProvider when it is for the same wallet; otherwise fetches it.
 */
export function useRole(address?: string): { role: Role; loading: boolean } {
  const shared = useContext(RoleContext)
  const useShared = shared !== null && shared.address === address
  const own = useContractQuery<Role>(
    () => fetchRole(address),
    'viewer',
    `role:${address ?? ''}`,
    !useShared,
  )
  if (useShared) return { role: shared.role, loading: shared.loading }
  return { role: own.data, loading: own.loading }
}
