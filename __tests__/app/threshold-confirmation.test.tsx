import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  thresholds: { thresholds: [], loading: false, error: null, reload: vi.fn() },
  run: vi.fn(),
  setThreshold: vi.fn(),
}))

vi.mock('@/lib/hooks', () => ({
  useThresholds: () => mocks.thresholds,
  useThresholdAdmin: () => ({ isThresholdAdmin: true }),
}))
vi.mock('@/components/WalletProvider', () => ({ useWallet: () => ({ address: 'GADMIN' }) }))
vi.mock('@/components/Notice', () => ({
  useTx: () => ({ run: mocks.run, pending: false, error: null, done: null, txHash: null, resourceFee: null }),
  TxStatus: () => null,
}))
vi.mock('@/lib/config', () => ({
  ASSETS: [{ contractId: 'asset-id', symbol: 'USDC' }],
  JURISDICTIONS: ['US'],
  assetSymbol: () => 'USDC',
}))
vi.mock('@/lib/format', () => ({ fromUnits: (n: bigint) => String(Number(n) / 10_000_000), toUnits: (s: string) => BigInt(Number(s) * 10_000_000) }))
vi.mock('@/lib/contract', () => ({ groupThresholds: () => ({ configured: [], other: [] }), removeThreshold: vi.fn(), setThreshold: mocks.setThreshold }))

import ThresholdsPage from '@/app/thresholds/page'

describe('threshold change confirmation', () => {
  it('shows the current and proposed threshold before submitting the transaction', () => {
    mocks.thresholds = {
      thresholds: [{ asset: 'asset-id', jurisdiction: 'US', amount: 500_000_000n }],
      loading: false,
      error: null,
      reload: vi.fn(),
    }
    mocks.run.mockReset()
    render(<ThresholdsPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Set Threshold' }))
    fireEvent.change(screen.getByPlaceholderText('Amount, e.g. 1000'), { target: { value: '75' } })
    fireEvent.change(screen.getByRole('combobox').at(0)!, { target: { value: 'asset-id' } })
    fireEvent.change(screen.getByRole('combobox').at(1)!, { target: { value: 'US' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save on-chain' }))

    expect(screen.getByRole('dialog')).toHaveTextContent(/50/)
    expect(screen.getByRole('dialog')).toHaveTextContent(/75/)
    expect(mocks.run).not.toHaveBeenCalled()
  })
})
