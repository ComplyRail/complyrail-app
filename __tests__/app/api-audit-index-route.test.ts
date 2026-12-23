// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  CONTRACT_ID: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  RPC_URL: 'https://rpc.example.com',
  SECRET: 'test-cron-secret',
  LATEST_LEDGER: 1234,
  BATCH_RESULT: { processedPages: 2, indexedEvents: 7, lastLedger: 1234, caughtUp: true },
  contractConfigured: true,
  acquireLock: vi.fn<(contractId: string, owner: string) => Promise<boolean>>(),
  releaseLock: vi.fn<(contractId: string, owner: string) => Promise<void>>(),
  getLatestLedger: vi.fn<() => Promise<{ sequence: number }>>(),
  indexAuditEventBatch: vi.fn(),
  serverUrls: [] as string[],
}))

vi.mock('@/lib/config', () => ({
  config: { contractId: state.CONTRACT_ID, rpcUrl: state.RPC_URL },
  get isContractConfigured() {
    return state.contractConfigured
  },
}))

vi.mock('@/lib/audit-store', () => ({
  auditStore: {
    acquireLock: state.acquireLock,
    releaseLock: state.releaseLock,
  },
}))

vi.mock('@/lib/audit-indexer', () => ({
  indexAuditEventBatch: state.indexAuditEventBatch,
}))

// The route only touches `new rpc.Server(url)` and `server.getLatestLedger()`.
vi.mock('@stellar/stellar-sdk', () => ({
  rpc: {
    Server: class {
      constructor(url: string) {
        state.serverUrls.push(url)
      }
      getLatestLedger() {
        return state.getLatestLedger()
      }
    },
  },
}))

import { GET } from '@/app/api/audit/index/route'

function cronRequest(token?: string) {
  return new Request('http://localhost/api/audit/index', {
    headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
  })
}

beforeEach(() => {
  state.contractConfigured = true
  state.serverUrls = []
  state.acquireLock.mockReset().mockResolvedValue(true)
  state.releaseLock.mockReset().mockResolvedValue(undefined)
  state.getLatestLedger.mockReset().mockResolvedValue({ sequence: state.LATEST_LEDGER })
  state.indexAuditEventBatch.mockReset().mockResolvedValue(state.BATCH_RESULT)
  vi.stubEnv('CRON_SECRET', state.SECRET)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('GET /api/audit/index', () => {
  describe('authorization', () => {
    it('returns 500 when CRON_SECRET is not configured', async () => {
      vi.stubEnv('CRON_SECRET', '')

      const response = await GET(cronRequest(state.SECRET))

      expect(response.status).toBe(500)
      expect(await response.json()).toEqual({ error: 'CRON_SECRET must be configured' })
      expect(state.acquireLock).not.toHaveBeenCalled()
      expect(state.indexAuditEventBatch).not.toHaveBeenCalled()
    })

    it('returns 401 with no Authorization header', async () => {
      const response = await GET(cronRequest())

      expect(response.status).toBe(401)
      expect(await response.json()).toEqual({ error: 'Unauthorized' })
      expect(state.acquireLock).not.toHaveBeenCalled()
    })

    it('returns 401 for a wrong bearer token', async () => {
      const response = await GET(cronRequest('not-the-secret'))

      expect(response.status).toBe(401)
      expect(await response.json()).toEqual({ error: 'Unauthorized' })
      expect(state.acquireLock).not.toHaveBeenCalled()
      expect(state.indexAuditEventBatch).not.toHaveBeenCalled()
    })

    it('returns 401 for a token of a different length without throwing', async () => {
      const response = await GET(cronRequest(`${state.SECRET}-and-more`))

      expect(response.status).toBe(401)
      expect(await response.json()).toEqual({ error: 'Unauthorized' })
    })

    it('returns 401 when the header is not a bearer token', async () => {
      const response = await GET(
        new Request('http://localhost/api/audit/index', {
          headers: { authorization: state.SECRET },
        }),
      )

      expect(response.status).toBe(401)
      expect(await response.json()).toEqual({ error: 'Unauthorized' })
    })
  })

  it('returns 503 when the contract is not configured', async () => {
    state.contractConfigured = false

    const response = await GET(cronRequest(state.SECRET))

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'The ComplyRail contract is not configured' })
    expect(state.acquireLock).not.toHaveBeenCalled()
    expect(state.getLatestLedger).not.toHaveBeenCalled()
    expect(state.indexAuditEventBatch).not.toHaveBeenCalled()
  })

  it('returns 409 and does not index when the lock is held', async () => {
    state.acquireLock.mockResolvedValue(false)

    const response = await GET(cronRequest(state.SECRET))

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'An audit indexing run is already in progress' })
    expect(state.getLatestLedger).not.toHaveBeenCalled()
    expect(state.indexAuditEventBatch).not.toHaveBeenCalled()
    // The request never owned the lock, so it must not release it.
    expect(state.releaseLock).not.toHaveBeenCalled()
  })

  it('returns 409 when the lock store is contended after a previous run', async () => {
    state.acquireLock.mockResolvedValueOnce(false)

    expect((await GET(cronRequest(state.SECRET))).status).toBe(409)

    state.acquireLock.mockResolvedValueOnce(true)
    expect((await GET(cronRequest(state.SECRET))).status).toBe(200)
    expect(state.indexAuditEventBatch).toHaveBeenCalledTimes(1)
  })

  it('indexes the batch, returns its result, and releases the lock', async () => {
    const response = await GET(cronRequest(state.SECRET))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(state.BATCH_RESULT)
    expect(response.headers.get('Cache-Control')).toBe('no-store')

    // The RPC server is built from the configured URL.
    expect(state.serverUrls).toEqual([state.RPC_URL])
    expect(state.getLatestLedger).toHaveBeenCalledTimes(1)

    expect(state.indexAuditEventBatch).toHaveBeenCalledTimes(1)
    const [serverArg, contractArg, ledgerArg, storeArg] = state.indexAuditEventBatch.mock.calls[0]
    expect(serverArg).toBeInstanceOf(Object)
    expect(contractArg).toBe(state.CONTRACT_ID)
    expect(ledgerArg).toBe(state.LATEST_LEDGER)
    expect(storeArg).toMatchObject({
      acquireLock: state.acquireLock,
      releaseLock: state.releaseLock,
    })

    expect(state.acquireLock).toHaveBeenCalledTimes(1)
    expect(state.acquireLock).toHaveBeenCalledWith(state.CONTRACT_ID, expect.any(String))

    expect(state.releaseLock).toHaveBeenCalledTimes(1)
    expect(state.releaseLock).toHaveBeenCalledWith(state.CONTRACT_ID, expect.any(String))

    // acquire and release must use the same owner token.
    const owner = state.acquireLock.mock.calls[0][1]
    expect(owner).not.toBe('')
    expect(state.releaseLock.mock.calls[0][1]).toBe(owner)
  })

  it('uses a fresh owner token for each run', async () => {
    await GET(cronRequest(state.SECRET))
    await GET(cronRequest(state.SECRET))

    const firstOwner = state.acquireLock.mock.calls[0][1]
    const secondOwner = state.acquireLock.mock.calls[1][1]
    expect(firstOwner).not.toBe(secondOwner)
    expect(state.releaseLock.mock.calls[0][1]).toBe(firstOwner)
    expect(state.releaseLock.mock.calls[1][1]).toBe(secondOwner)
  })

  it('releases the lock and returns 500 when indexing throws', async () => {
    state.indexAuditEventBatch.mockRejectedValue(new Error('RPC exploded'))

    const response = await GET(cronRequest(state.SECRET))

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'RPC exploded' })
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(state.releaseLock).toHaveBeenCalledTimes(1)
    expect(state.releaseLock).toHaveBeenCalledWith(state.CONTRACT_ID, state.acquireLock.mock.calls[0][1])
  })

  it('releases the lock and returns 500 when reading the latest ledger throws', async () => {
    state.getLatestLedger.mockRejectedValue(new Error('RPC unavailable'))

    const response = await GET(cronRequest(state.SECRET))

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'RPC unavailable' })
    expect(state.indexAuditEventBatch).not.toHaveBeenCalled()
    expect(state.releaseLock).toHaveBeenCalledTimes(1)
  })

  it('stringifies non-Error throws', async () => {
    state.indexAuditEventBatch.mockRejectedValue('plain string failure')

    const response = await GET(cronRequest(state.SECRET))

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'plain string failure' })
    expect(state.releaseLock).toHaveBeenCalledTimes(1)
  })

  it('returns 500 when releasing the lock fails, and does not leak the result', async () => {
    state.releaseLock.mockRejectedValue(new Error('lock store down'))

    const response = await GET(cronRequest(state.SECRET))

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'lock store down' })
  })
})
