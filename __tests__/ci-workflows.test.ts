// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const read = (file: string) => readFileSync(file, 'utf8')
const workflow = (name: string) => read(path.join('.github/workflows', name))

describe('CI workflow configuration', () => {
  it('pins Node in .nvmrc and reads it in every workflow', () => {
    const nvmrc = read('.nvmrc').trim()
    const pkg = JSON.parse(read('package.json'))

    expect(nvmrc).toBe('22')
    expect(pkg.engines?.node).toContain('22')

    for (const file of readdirSync('.github/workflows')) {
      const yml = read(path.join('.github/workflows', file))
      if (!yml.includes('actions/setup-node')) continue
      expect(yml, file).toContain("node-version-file: '.nvmrc'")
      expect(yml, file).not.toMatch(/node-version:\s*['"]?22/)
    }
  })

  it('gates Vercel deployment on a successful CI push run and keeps manual override', () => {
    const yml = workflow('deploy-vercel.yml')

    expect(yml).toMatch(/workflow_run:\s*\n\s*workflows:\s*\[CI\]/)
    expect(yml).toMatch(/types:\s*\[completed\]/)
    expect(yml).toContain("github.event.workflow_run.conclusion == 'success'")
    expect(yml).toContain("github.event.workflow_run.event == 'push'")
    expect(yml).toContain('workflow_dispatch:')
    expect(yml).toContain("github.event_name == 'workflow_dispatch'")
    expect(yml).not.toMatch(/^\s+push:\s*$/m)
  })

  it('runs dashboard CI when the testnet deployment record changes', () => {
    const yml = workflow('ci.yml')

    expect(yml).not.toContain('paths-ignore')
    expect(yml.match(/contracts\/deployments\/testnet\.json/g)).toHaveLength(2)
    expect(yml.match(/'!contracts\/\*\*'/g)).toHaveLength(2)
  })

  it('publishes checksum and build provenance on tag releases', () => {
    const yml = workflow('contracts.yml')

    expect(yml).toMatch(/tags:\s*\['v\*'\]/)
    expect(yml).toContain('complyrail.wasm.sha256')
    expect(yml).toContain('actions/attest-build-provenance@v2')
    expect(yml).toContain('attestations: write')
    expect(yml).toContain('id-token: write')
    expect(yml).toContain("startsWith(github.ref, 'refs/tags/')")
    expect(yml).toContain('gh attestation download')
    expect(yml).toContain('gh release create')
    expect(yml).toContain('release/complyrail.wasm.provenance.jsonl')
  })
})
