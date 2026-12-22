import { describe, expect, it } from 'vitest'
import assets from '@/config/assets.json'

describe('SDEX USDC asset configuration', () => {
  it('uses the configured testnet USDC issuer', () => {
    const usdc = assets.find(asset => asset.symbol === 'USDC')

    expect(usdc?.issuer).toBe('GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5')
  })
})
