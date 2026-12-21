import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { openIvmsPayload, sealIvmsPayload } from '@/lib/ivms-crypto'
import { IvmsDecryptPanel } from '@/app/payments/view/IvmsDecryptPanel'
import { PaymentDetail } from '@/app/payments/view/PaymentDetail'

vi.mock('@/lib/contract', () => ({ sha256Hex: vi.fn().mockResolvedValue('computed-hash') }))
vi.mock('@/lib/hooks', () => ({
  usePayment: () => ({ payment: null, loading: false, error: null }),
  useVasp: () => ({ vasp: null }), useAdmin: () => ({ admin: null }),
  useLedgerClock: () => ({ now: 0 }),
}))
vi.mock('@/components/WalletProvider', () => ({ useWallet: () => ({ address: null }) }))
vi.mock('@/components/Notice', () => ({ ExplorerLink: ({ children }: any) => children, TxStatus: () => null, useTx: () => ({ run: vi.fn() }) }))
vi.mock('@/components/ClockWarning', () => ({ ClockWarning: () => null }))
vi.mock('@/app/payments/view/IvmsDecryptPanel', () => ({ IvmsDecryptPanel: () => null }))
vi.mock('@/lib/config', () => ({ assetSymbol: () => 'XLM' }))
vi.mock('@/lib/format', () => ({ formatAddress: (v: string) => v, fromUnits: (v: string) => v }))
vi.mock('@/lib/ivms', () => ({ verifyIvmsPayload: vi.fn() }))
vi.mock('@/lib/ivms-crypto', () => ({ openIvmsPayload: vi.fn() }))

describe('issue 270: mismatch hash diagnostics', () => {
  it('shows computed and on-chain hashes with copy controls on mismatch', () => {
    render(<PaymentDetail id="7" />)
    expect(screen.getByText('Computed payload hash')).toBeTruthy()
    expect(screen.getByText('On-chain attestation hash')).toBeTruthy()
    expect(screen.getByRole('button', { name: /copy computed hash/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /copy on-chain hash/i })).toBeTruthy()
  })
})

