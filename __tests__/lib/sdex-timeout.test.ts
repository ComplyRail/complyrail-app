import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchSdexPrice } from '@/lib/sdex'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fetchSdexPrice request failures', () => {
  it('propagates an abort failure from the Horizon fetch', async () => {
    const abortError = new DOMException('The operation was aborted', 'AbortError')
    const fetchMock = vi.fn().mockRejectedValue(abortError)
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      fetchSdexPrice({ baseAsset: { type: 'native' }, counterAsset: { type: 'native' } }),
    ).rejects.toBe(abortError)
  })
})
