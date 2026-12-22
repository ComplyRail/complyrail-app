import { describe, expect, it, vi } from 'vitest'

describe('wallet network passphrase exports', () => {
  it('matches the environment-driven network configuration', async () => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_NETWORK_PASSPHRASE', 'Custom Stellar Network')

    const [{ config }, wallet] = await Promise.all([
      import('@/lib/config'),
      import('@/lib/wallet'),
    ])

    expect(wallet.NETWORK_PASSPHRASE).toBe(config.networkPassphrase)
    expect(wallet.PUBLIC_NETWORK_PASSPHRASE).toBe(config.networkPassphrase)

    vi.unstubAllEnvs()
    vi.resetModules()
  })
})
