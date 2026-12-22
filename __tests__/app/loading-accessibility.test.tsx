import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  payments: { payments: [], total: 0, hasMore: false, loadMore: vi.fn(), loadingMore: false, moreError: null, loading: true, error: null },
  vasps: { vasps: [], loading: true, error: null, reload: vi.fn() },
}))

vi.mock('@/lib/hooks', () => ({
  usePayments: () => mocks.payments,
  usePendingPayments: () => ({ payments: [], hasMore: false, loadMore: vi.fn(), loadingMore: false, moreError: null, loading: false, error: null }),
  useVasps: () => mocks.vasps,
  useRole: () => ({ role: 'viewer', loading: false }),
  useLedgerClock: () => ({ now: 1000, source: 'ledger', loading: false }),
}))
vi.mock('@/components/WalletProvider', () => ({ useWallet: () => ({ address: undefined }) }))
vi.mock('@/lib/config', () => ({ isContractConfigured: true, ASSETS: [], assetSymbol: () => 'USDC', explorerBase: '' }))
vi.mock('@/components/Notice', () => ({ TxStatus: () => null, useTx: () => ({ pending: false, error: null, done: null, run: vi.fn() }), ExplorerLink: () => null }))
vi.mock('@/lib/format', () => ({ formatDate: () => '', fromUnits: () => '0' }))

import PaymentsPage from '@/app/payments/page'
import VaspsPage from '@/app/vasps/page'

describe('accessible loading skeletons', () => {
  it('renders payment list skeletons in a busy region', () => {
    render(<PaymentsPage />)
    expect(screen.getByRole('region', { name: /payments/i })).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByTestId('table-skeleton')).toBeInTheDocument()
  })

  it('renders VASP list skeletons in a busy region', () => {
    render(<VaspsPage />)
    expect(screen.getByRole('region', { name: /vasp/i })).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByTestId('table-skeleton')).toBeInTheDocument()
  })
})
