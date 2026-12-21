'use client'

import Link from 'next/link'
import { useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { usePayments, usePendingPayments } from '@/lib/hooks'
import { StatusBadge } from '@/components/StatusBadge'
import { assetSymbol } from '@/lib/config'
import { fromUnits } from '@/lib/format'
import { PaymentStatus } from '@/lib/types'
import { ResponsiveTable } from '@/components/ResponsiveTable'
import { CopyableValue } from '@/components/CopyableValue'
import { findPaymentByAttestation } from '@/lib/contract'

const STATUS_OPTIONS: Array<{ value: '' | PaymentStatus; label: string }> = [
  { value: '', label: 'All statuses' },
  { value: PaymentStatus.Pending, label: 'Pending' },
  { value: PaymentStatus.Released, label: 'Released' },
  { value: PaymentStatus.Rejected, label: 'Rejected' },
  { value: PaymentStatus.Reclaimed, label: 'Reclaimed' },
]

type Tab = 'all' | 'needs-action'

const ATTESTATION_HASH_RE = /^[0-9a-fA-F]{64}$/

export default function PaymentsPage() {
  const { payments, total, hasMore, loadMore, loadingMore, moreError, loading, error } = usePayments()
  const { payments: pendingPayments, hasMore: pendingHasMore, loadMore: pendingLoadMore, loadingMore: pendingLoadingMore, moreError: pendingMoreError, loading: pendingLoading, error: pendingError } = usePendingPayments()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const tab = (searchParams.get('tab') as Tab | null) || 'all'
  const statusFilter = (searchParams.get('status') as PaymentStatus | null) || ''
  const addressFilter = searchParams.get('vasp') || ''

  // Attestation hash lookup (issue #253)
  const [hashInput, setHashInput] = useState('')
  const [hashLookupId, setHashLookupId] = useState<string | null | undefined>(undefined)
  const [hashLookupLoading, setHashLookupLoading] = useState(false)
  const [hashLookupError, setHashLookupError] = useState<string | null>(null)

  const handleHashLookup = async (e: React.FormEvent) => {
    e.preventDefault()
    const hash = hashInput.trim()
    if (!ATTESTATION_HASH_RE.test(hash)) {
      setHashLookupError('Enter a 64-character hex hash.')
      return
    }
    setHashLookupLoading(true)
    setHashLookupError(null)
    setHashLookupId(undefined)
    try {
      const id = await findPaymentByAttestation(hash)
      setHashLookupId(id)
      if (id === null) setHashLookupError('No payment found for that attestation hash.')
    } catch (e) {
      setHashLookupError(e instanceof Error ? e.message : 'Lookup failed.')
    } finally {
      setHashLookupLoading(false)
    }
  }

  const setTab = (next: Tab) => {
    const params = new URLSearchParams(searchParams.toString())
    if (next === 'all') params.delete('tab')
    else params.set('tab', next)
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const setFilters = (next: { status?: string; vasp?: string }) => {
    const params = new URLSearchParams(searchParams.toString())
    const status = next.status ?? statusFilter
    const vasp = next.vasp ?? addressFilter
    if (status) params.set('status', status)
    else params.delete('status')
    if (vasp) params.set('vasp', vasp)
    else params.delete('vasp')
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const count = (s: PaymentStatus) => payments.filter(p => p.status === s).length
  const awaitingAttestation = payments.filter(
    p => p.status === PaymentStatus.Pending && p.requiresAttestation && !p.attestationHash,
  ).length
  const pending = count(PaymentStatus.Pending) - awaitingAttestation

  const needle = addressFilter.trim().toLowerCase()

  const applyFilters = (list: typeof payments) =>
    list.filter(p => {
      if (statusFilter && p.status !== statusFilter) return false
      if (!needle) return true
      return [p.fromVasp, p.toVasp, p.beneficiary].some(addr => addr.toLowerCase().includes(needle))
    })

  const filteredPayments = applyFilters(payments)
  const filteredPending = applyFilters(pendingPayments)

  const isNeedsAction = tab === 'needs-action'
  const displayPayments = isNeedsAction ? filteredPending : filteredPayments
  const displayLoading = isNeedsAction ? pendingLoading : loading
  const displayError = isNeedsAction ? pendingError : error
  const displayHasMore = isNeedsAction ? pendingHasMore : hasMore
  const displayLoadMore = isNeedsAction ? pendingLoadMore : loadMore
  const displayLoadingMore = isNeedsAction ? pendingLoadingMore : loadingMore
  const displayMoreError = isNeedsAction ? pendingMoreError : moreError
  const displayEmpty = isNeedsAction ? pendingPayments.length === 0 : payments.length === 0

  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8 flex justify-between items-start gap-4">
          <div>
            <h1 className="text-3xl font-bold">Payment Queue</h1>
            <p className="text-muted-foreground">Inter-VASP payments held in the ComplyRail escrow</p>
          </div>
          <Link href="/payments/new" className="px-4 py-2 rounded bg-primary text-primary-foreground hover:opacity-90">
            Submit Payment
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
          <Stat label="Total" value={payments.length} />
          <Stat label="Pending" value={pending} className="text-yellow-600" />
          <Stat label="Awaiting attestation" value={awaitingAttestation} className="text-orange-600" />
          <Stat label="Released" value={count(PaymentStatus.Released)} className="text-green-600" />
          <Stat label="Rejected" value={count(PaymentStatus.Rejected)} className="text-red-600" />
          <Stat label="Reclaimed" value={count(PaymentStatus.Reclaimed)} className="text-purple-600" />
        </div>
        <p className="mb-4 text-xs text-muted-foreground">
          Counts cover the {payments.length} loaded payment{payments.length === 1 ? '' : 's'}.
        </p>

        <div className="mb-6 bg-card border border-border rounded-lg p-4">
          <p className="text-sm font-medium mb-2">Look up by attestation hash</p>
          <form onSubmit={handleHashLookup} className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <input
              value={hashInput}
              onChange={e => { setHashInput(e.target.value); setHashLookupError(null); setHashLookupId(undefined) }}
              placeholder="64-character hex hash"
              className="flex-1 px-3 py-2 border border-border rounded bg-background font-mono text-sm"
              aria-label="Attestation hash"
              maxLength={64}
            />
            <button
              type="submit"
              disabled={hashLookupLoading}
              className="px-4 py-2 rounded bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 text-sm"
            >
              {hashLookupLoading ? 'Looking up…' : 'Find payment'}
            </button>
          </form>
          {hashLookupError && <p className="mt-2 text-sm text-red-600">{hashLookupError}</p>}
          {hashLookupId && (
            <p className="mt-2 text-sm">
              Found:{' '}
              <Link href={`/payments/view?id=${hashLookupId}`} className="text-primary hover:underline font-mono">
                #{hashLookupId}
              </Link>
            </p>
          )}
        </div>

        <div className="mb-4 flex gap-2 border-b border-border">
          <TabButton active={!isNeedsAction} onClick={() => setTab('all')}>All payments</TabButton>
          <TabButton active={isNeedsAction} onClick={() => setTab('needs-action')}>Needs action</TabButton>
        </div>

        <div className="mb-4 flex flex-col gap-3 sm:flex-row">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">Status</span>
            <select
              value={statusFilter}
              onChange={e => setFilters({ status: e.target.value })}
              className="px-3 py-2 border border-border rounded bg-background"
              aria-label="Filter by status"
            >
              {STATUS_OPTIONS.map(opt => (
                <option key={opt.value || 'all'} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm flex-1">
            <span className="text-muted-foreground">VASP address</span>
            <input
              value={addressFilter}
              onChange={e => setFilters({ vasp: e.target.value })}
              placeholder="Search by VASP address"
              className="px-3 py-2 border border-border rounded bg-background font-mono"
              aria-label="Search by VASP address"
            />
          </label>
        </div>

        {displayLoading ? (
          <div className="text-center text-muted-foreground py-12">Loading from contract…</div>
        ) : displayError ? (
          <div className="text-center text-red-600 py-12">Error: {displayError}</div>
        ) : displayEmpty ? (
          <div className="text-center text-muted-foreground py-12">
            {isNeedsAction ? 'No payments need action' : 'No payments yet'}
          </div>
        ) : displayPayments.length === 0 ? (
          <div className="text-center text-muted-foreground py-12">No payments match the current filters</div>
        ) : (
          <ResponsiveTable
            rows={displayPayments}
            rowKey={p => p.id}
            columns={[
              { header: '#', className: 'font-mono text-sm', cell: p => (
                <Link href={`/payments/view?id=${p.id}`} className="text-primary hover:underline">#{p.id}</Link>
              ) },
              { header: 'From VASP', className: 'font-mono text-sm', cell: p => (
                <CopyableValue value={p.fromVasp} variant="address" label="Copy from VASP address" />
              ) },
              { header: 'To VASP', className: 'font-mono text-sm', cell: p => (
                <CopyableValue value={p.toVasp} variant="address" label="Copy to VASP address" />
              ) },
              { header: 'Amount', className: 'font-mono', cell: p => <>{fromUnits(p.amount)} {assetSymbol(p.asset)}</> },
              { header: 'Status', cell: p => <StatusBadge status={p.status} type="payment" /> },
              { header: 'Created', className: 'text-sm text-muted-foreground', cell: p => new Date(p.createdAt * 1000).toLocaleString() },
            ]}
          />
        )}

        {displayHasMore && (
          <div className="mt-4 flex flex-col items-center gap-2">
            <button onClick={displayLoadMore} disabled={displayLoadingMore}
              className="px-4 py-2 rounded border border-border bg-card hover:bg-muted disabled:opacity-50">
              {displayLoadingMore ? 'Loading…' : 'Load more'}
            </button>
            {displayMoreError && <p className="text-sm text-red-600">Error: {displayMoreError}</p>}
          </div>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value, className = '' }: { label: string; value: number; className?: string }) {
  return (
    <div className="bg-card border border-border rounded-lg p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold ${className}`}>{value}</div>
    </div>
  )
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
        active
          ? 'border-primary text-primary'
          : 'border-transparent text-muted-foreground hover:text-foreground'
      }`}
    >
      {children}
    </button>
  )
}
