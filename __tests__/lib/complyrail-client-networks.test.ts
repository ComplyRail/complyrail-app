// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { networks } from '@/packages/complyrail-client/src'

describe('complyrail-client networks export', () => {
  it('exports a testnet entry with passphrase and contract id', () => {
    expect(networks.testnet.networkPassphrase).toBe('Test SDF Network ; September 2015')
    expect(networks.testnet.contractId).toMatch(/^C[A-Z2-7]{55}$/)
  })
})
