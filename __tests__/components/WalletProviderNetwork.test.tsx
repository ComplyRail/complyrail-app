import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const PUBLIC_PASSPHRASE = 'Public Global Stellar Network ; September 2015'

const { kit, clearClientCache } = vi.hoisted(() => ({
  kit: {
    init: vi.fn(),
    setWallet: vi.fn(),
    fetchAddress: vi.fn(),
    disconnect: vi.fn(),
    authModal: vi.fn(),
    signTransaction: vi.fn(),
    getNetwork: vi.fn(),
    selectedModule: { productId: 'freighter' },
  },
  clearClientCache: vi.fn(),
}))

vi.mock('@creit.tech/stellar-wallets-kit/sdk', () => ({ StellarWalletsKit: kit }))
vi.mock('@creit.tech/stellar-wallets-kit/modules/utils', () => ({ defaultModules: () => [] }))
vi.mock('@/lib/config', () => ({ config: { networkPassphrase: 'Public Global Stellar Network ; September 2015' } }))
vi.mock('@/lib/contract', () => ({ clearClientCache }))

import { WalletProvider, useWallet } from '@/components/WalletProvider'

function Probe() {
  const { address, connect } = useWallet()
  return (
    <div>
      <span data-testid="address">{address ?? 'none'}</span>
      <button onClick={connect}>Connect</button>
    </div>
  )
}

describe('WalletProvider — network initialisation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    kit.authModal.mockResolvedValue({ address: 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7' })
  })

  it('initialises the kit with the configured network passphrase, not hardcoded testnet', async () => {
    render(
      <WalletProvider>
        <Probe />
      </WalletProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))

    await waitFor(() => expect(kit.init).toHaveBeenCalledTimes(1))
    expect(kit.init).toHaveBeenCalledWith(
      expect.objectContaining({ network: PUBLIC_PASSPHRASE }),
    )
  })

  it('reads the connected wallet network after connect so the app can detect a mismatch', async () => {
    kit.getNetwork.mockResolvedValue({
      network: 'Testnet',
      networkPassphrase: 'Test SDF Network ; September 2015',
    })
    render(
      <WalletProvider>
        <Probe />
      </WalletProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))

    await waitFor(() => expect(screen.getByTestId('address').textContent).not.toBe('none'))
    expect(kit.getNetwork).toHaveBeenCalledTimes(1)
  })
})
