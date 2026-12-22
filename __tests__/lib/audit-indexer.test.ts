// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { xdr } from '@stellar/stellar-sdk'
import { indexAuditEventBatch } from '@/lib/audit-indexer'
import type { AuditIndexerCursor } from '@/lib/audit-indexer'

type Request = { startLedger?: number; cursor?: string }

function rpcEvent(id: string, ledger: number) {
  return {
    id,
    ledger,
    ledgerClosedAt: '2026-01-01T00:00:00Z',
    txHash: 'tx-hash',
    topic: [xdr.ScVal.scvSymbol('unknown_event')],
    value: xdr.ScVal.scvVoid(),
  }
}

function fakeServer(pages: Array<{ events: ReturnType<typeof rpcEvent>[]; cursor: string }>) {
  const requests: Request[] = []
  const getEvents = vi.fn(async (request: Request) => {
    requests.push(request)
    const page = pages.shift()
    if (!page) throw new Error('Unexpected RPC request')
    return page
  })
  return { server: { getEvents } as never, requests }
}

describe('indexAuditEventBatch cursor checkpoints', () => {
  it.each(['att_ack', 'pay_ovr', 'pay_qry', 'pay_canc', 'ttl_set', 'pause_set', 'ast_set'])(
    'indexes the %s event emitted by the contract',
    async topic => {
      const event = { ...rpcEvent(`event-${topic}`, 190_000), topic: [xdr.ScVal.scvSymbol(topic)] }
      const { server } = fakeServer([{ events: [event], cursor: '' }])
      let saved: unknown[] = []
      const store = {
        getCursor: vi.fn(async () => ({ lastLedger: 0, rpcCursor: null })),
        savePage: vi.fn(async (_contractId: string, events: unknown[]) => { saved = events }),
      }

      await indexAuditEventBatch(server, 'CONTRACT', 200_000, store)

      expect(saved).toHaveLength(1)
      expect(saved[0]).toMatchObject({ type: topic })
    },
  )

  it('resumes a partial scan by RPC cursor and then starts after the completed ledger', async () => {
    let cursor: AuditIndexerCursor = { lastLedger: 0, rpcCursor: null }
    const store = {
      getCursor: vi.fn(async () => cursor),
      savePage: vi.fn(async (_contractId: string, _events: unknown[], next: AuditIndexerCursor) => {
        cursor = next
      }),
    }
    const { server, requests } = fakeServer([
      { events: Array.from({ length: 1000 }, (_, i) => rpcEvent(`first-${i}`, 190_000)), cursor: 'resume-here' },
      { events: [rpcEvent('last', 190_001)], cursor: 'finished' },
      { events: [], cursor: 'next-ledger' },
    ])

    const first = await indexAuditEventBatch(server, 'CONTRACT', 200_000, store, 1)
    expect(first).toMatchObject({ processedPages: 1, caughtUp: false, lastLedger: 190_000 })
    expect(requests[0]).toMatchObject({ startLedger: 85_000 })
    expect(cursor).toEqual({ lastLedger: 190_000, rpcCursor: 'resume-here' })

    const second = await indexAuditEventBatch(server, 'CONTRACT', 200_100, store)
    expect(second).toMatchObject({ processedPages: 1, caughtUp: true, lastLedger: 200_100 })
    expect(requests[1]).toMatchObject({ cursor: 'resume-here' })
    expect(requests[1].startLedger).toBeUndefined()
    expect(cursor).toEqual({ lastLedger: 200_100, rpcCursor: null })

    await indexAuditEventBatch(server, 'CONTRACT', 200_101, store)
    expect(requests[2]).toMatchObject({ startLedger: 200_101 })
    expect(requests[2].cursor).toBeUndefined()
  })

  it('rejects invalid page limits rather than silently skipping indexing', async () => {
    const store = { getCursor: vi.fn(), savePage: vi.fn() }
    await expect(indexAuditEventBatch({} as never, 'CONTRACT', 1, store, 0)).rejects.toThrow(
      'maxPages must be a positive integer',
    )
    expect(store.getCursor).not.toHaveBeenCalled()
  })

  it('continues after a short page when the RPC supplies a pagination cursor', async () => {
    let cursor: AuditIndexerCursor = { lastLedger: 0, rpcCursor: null }
    const store = {
      getCursor: vi.fn(async () => cursor),
      savePage: vi.fn(async (_contractId: string, _events: unknown[], next: AuditIndexerCursor) => {
        cursor = next
      }),
    }
    const { server, requests } = fakeServer([
      { events: [rpcEvent('short-first', 190_000)], cursor: 'more-events' },
      { events: [rpcEvent('short-second', 190_001)], cursor: 'finished' },
      { events: [], cursor: 'end-of-range' },
    ])

    const result = await indexAuditEventBatch(server, 'CONTRACT', 200_000, store)

    expect(result).toMatchObject({ processedPages: 3, caughtUp: true, lastLedger: 200_000 })
    expect(requests.map(request => request.cursor)).toEqual([undefined, 'more-events', 'finished'])
    expect(store.savePage).toHaveBeenCalledTimes(3)
  })

  it('reports the ledger lag remaining after a bounded indexing run', async () => {
    const store = {
      getCursor: vi.fn(async () => ({ lastLedger: 150_000, rpcCursor: null })),
      savePage: vi.fn(async () => undefined),
    }
    const { server } = fakeServer([
      { events: Array.from({ length: 1000 }, (_, i) => rpcEvent(`bounded-${i}`, 150_000)), cursor: 'next-page' },
    ])

    const result = await indexAuditEventBatch(server, 'CONTRACT', 200_000, store, 1)

    expect(result).toMatchObject({ lastLedger: 150_000, caughtUp: false })
    expect(200_000 - result.lastLedger).toBe(50_000)
  })

  it('keeps the previous successful checkpoint when an indexing request fails', async () => {
    const store = {
      getCursor: vi.fn(async () => ({ lastLedger: 199_000, rpcCursor: null })),
      savePage: vi.fn(async () => undefined),
    }
    const server = { getEvents: vi.fn(async () => { throw new Error('RPC unavailable') }) } as never

    await expect(indexAuditEventBatch(server, 'CONTRACT', 200_000, store)).rejects.toThrow('RPC unavailable')
    expect(store.savePage).not.toHaveBeenCalled()
  })
})
