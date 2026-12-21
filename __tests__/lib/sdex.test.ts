import { afterEach, describe, expect, it, vi } from 'vitest'
import { comparePrices, fetchSdexPrice } from '@/lib/sdex'

const baseAsset = { type: 'native' as const }
const counterAsset = {
  type: 'credit_alphanum4' as const,
  code: 'USDC',
  issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fetchSdexPrice', () => {
  it('builds the Horizon request and derives price values from the latest traded bucket', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        _embedded: {
          records: [
            { timestamp: 'newest', trade_count: '0', open: '0', close: '0', avg: '0' },
            { timestamp: 'traded', trade_count: '3', open: '2', close: '4', avg: '3.25' },
          ],
        },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const price = await fetchSdexPrice({
      baseAsset,
      counterAsset,
      horizonUrl: 'https://horizon.example/',
      resolution: 60_000,
      limit: 2,
    })

    expect(fetchMock).toHaveBeenCalledOnce()
    const url = new URL(fetchMock.mock.calls[0][0] as string)
    expect(url.origin).toBe('https://horizon.example')
    expect(url.pathname).toBe('/trade_aggregations')
    expect(url.searchParams.get('base_asset_type')).toBe('native')
    expect(url.searchParams.get('counter_asset_issuer')).toBe(counterAsset.issuer)
    expect(url.searchParams.get('start_time')).toBe('1699999880000')
    expect(url.searchParams.get('order')).toBe('desc')
    expect(price).toMatchObject({ mid: 3, vwap: 3.25, tradeCount: 3, timestamp: 'traded' })
  })

  it('returns null when Horizon has no traded buckets', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ _embedded: { records: [] } }) }))
    await expect(fetchSdexPrice({ baseAsset, counterAsset })).resolves.toBeNull()
  })

  it('throws a useful error for a non-success Horizon response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503, text: async () => 'unavailable' }))
    await expect(fetchSdexPrice({ baseAsset, counterAsset })).rejects.toThrow(
      'Horizon /trade_aggregations returned 503: unavailable',
    )
  })
})

describe('comparePrices', () => {
  const sdexPrice = {
    mid: 100,
    vwap: 100,
    tradeCount: 1,
    timestamp: 'bucket',
    bucket: {} as never,
  }

  it('reports the percentage divergence and applies the tolerance boundary', () => {
    expect(comparePrices(105, sdexPrice)).toMatchObject({ withinTolerance: true, divergencePct: 5 })
    expect(comparePrices(106, sdexPrice)).toMatchObject({ withinTolerance: false, divergencePct: 6 })
  })

  it('treats a zero SDEX mid-price as infinite divergence', () => {
    expect(comparePrices(1, { ...sdexPrice, mid: 0 })).toMatchObject({ withinTolerance: false, divergencePct: Infinity })
  })
})
