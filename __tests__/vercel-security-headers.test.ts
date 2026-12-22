// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

describe('Vercel security headers', () => {
  it('sets frame, referrer, content type and permissions policies for every route', () => {
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'))
    const headers = vercel.headers.find((entry: { source: string }) => entry.source === '/(.*)').headers
    const values = Object.fromEntries(headers.map((header: { key: string; value: string }) => [header.key.toLowerCase(), header.value]))

    expect(values['x-frame-options']).toBe('DENY')
    expect(values['referrer-policy']).toBe('strict-origin-when-cross-origin')
    expect(values['x-content-type-options']).toBe('nosniff')
    expect(values['permissions-policy']).toBeTruthy()
  })
})
