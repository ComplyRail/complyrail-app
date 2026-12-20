// Seed the deployed testnet contract with a realistic demo flow.
//
//   TESTNET_ADMIN_SECRET=S... node scripts/seed-testnet.mjs
//
// Creates two fresh Friendbot-funded demo VASPs, registers them, sets XLM
// thresholds, and runs four payments covering every path: instant settlement,
// attest + release, rejection with refund, and one left awaiting release.
// Testnet only. The admin secret is read from the environment and never printed.

import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { Asset, Keypair, Networks, contract } from '@stellar/stellar-sdk'
import { buildIvmsPayload, canonicalJson } from '../lib/contract.ts'
import { IVMS101_VERSION } from '../lib/types.ts'

const RPC_URL = process.env.RPC_URL || 'https://soroban-testnet.stellar.org'
const PASSPHRASE = Networks.TESTNET
const XLM = 10_000_000n // 7 decimals

const deployment = JSON.parse(readFileSync(new URL('../contracts/deployments/testnet.json', import.meta.url)))
const contractId = deployment.contractId
if (!/^C[A-Z2-7]{55}$/.test(contractId || '')) throw new Error('No contract ID in contracts/deployments/testnet.json')

const secret = process.env.TESTNET_ADMIN_SECRET
if (!secret) throw new Error('Set TESTNET_ADMIN_SECRET (the admin secret key, S...)')
const admin = Keypair.fromSecret(secret.trim())
if (deployment.admin && admin.publicKey() !== deployment.admin) {
  throw new Error(`TESTNET_ADMIN_SECRET belongs to ${admin.publicKey()}, but the contract admin is ${deployment.admin}`)
}
const thresholdSecret = process.env.TESTNET_THRESHOLD_ADMIN_SECRET
if (!thresholdSecret) throw new Error('Set TESTNET_THRESHOLD_ADMIN_SECRET (the threshold admin secret key, S...)')
const thresholdAdmin = Keypair.fromSecret(thresholdSecret.trim())
if (thresholdAdmin.publicKey() === admin.publicKey()) {
  throw new Error('The threshold admin must be a different key from the admin')
}
if (deployment.thresholdAdmin && thresholdAdmin.publicKey() !== deployment.thresholdAdmin) {
  throw new Error(`TESTNET_THRESHOLD_ADMIN_SECRET belongs to ${thresholdAdmin.publicKey()}, but the threshold admin is ${deployment.thresholdAdmin}`)
}

// Run marker: records the demo VASP addresses and which seed steps already
// completed, so a re-run skips them instead of registering new VASPs.
const seedPath = new URL('../contracts/deployments/testnet-seed.json', import.meta.url)
const seed = existsSync(seedPath) ? JSON.parse(readFileSync(seedPath)) : {}
if (seed.contractId && seed.contractId !== contractId) {
  throw new Error(
    `contracts/deployments/testnet-seed.json belongs to contract ${seed.contractId}, not ${contractId}. ` +
      'Delete it to seed the new contract from scratch.',
  )
}
seed.contractId = contractId
seed.steps = seed.steps || {}
const saveSeed = () => writeFileSync(seedPath, `${JSON.stringify(seed, null, 2)}\n`)
const done = (step) => Boolean(seed.steps[step])
const markDone = (step) => {
  seed.steps[step] = new Date().toISOString()
  saveSeed()
}

const xlmSac = Asset.native().contractId(PASSPHRASE)
const explorer = 'https://stellar.expert/explorer/testnet'
const log = []
const say = (line) => {
  console.log(line)
  log.push(line)
}

async function fund(pk) {
  const res = await fetch(`https://friendbot.stellar.org?addr=${pk}`)
  // 400 = already funded; that's fine.
  if (!res.ok && res.status !== 400) throw new Error(`Friendbot failed for ${pk}: ${res.status}`)
}

// Verify the RPC endpoint is actually testnet before any transaction is sent.
// A misconfigured RPC_URL pointing at mainnet would otherwise burn real funds.
export async function assertTestnetRpc(rpcUrl, expectedPassphrase = PASSPHRASE, fetchImpl = fetch) {
  const res = await fetchImpl(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getNetwork' }),
  })
  if (!res.ok) throw new Error(`RPC network check failed: ${rpcUrl} returned HTTP ${res.status}`)
  const body = await res.json()
  const passphrase = body?.result?.passphrase
  if (!passphrase) throw new Error(`RPC network check failed: no passphrase in getNetwork response from ${rpcUrl}`)
  if (passphrase !== expectedPassphrase) {
    throw new Error(
      `Refusing to seed: RPC ${rpcUrl} is on network "${passphrase}", expected testnet "${expectedPassphrase}". ` +
        'Point RPC_URL at a testnet endpoint.',
    )
  }
  return passphrase
}

const clients = new Map()
async function as(kp) {
  if (!clients.has(kp.publicKey())) {
    clients.set(
      kp.publicKey(),
      await contract.Client.from({
        contractId,
        rpcUrl: RPC_URL,
        networkPassphrase: PASSPHRASE,
        publicKey: kp.publicKey(),
        ...contract.basicNodeSigner(kp, PASSPHRASE),
      }),
    )
  }
  return clients.get(kp.publicKey())
}

const unwrap = (v) => (v && typeof v.unwrap === 'function' ? v.unwrap() : v)

async function call(kp, method, args, label) {
  const client = await as(kp)
  const tx = await client[method](args)
  unwrap(tx.result) // surface contract errors from simulation
  const sent = await tx.signAndSend()
  const hash = sent.sendTransactionResponse?.hash ?? sent.getTransactionResponse?.txHash ?? ''
  say(`✓ ${label}${hash ? ` — ${explorer}/tx/${hash}` : ''}`)
  return unwrap(sent.result)
}

// Same payload builder and canonical form as the dashboard, so seeded
// attestation hashes match what the app computes for the same input.
const ivmsHash = async (paymentId, originator, beneficiary, amount) => {
  const payload = buildIvmsPayload({
    paymentId: String(paymentId),
    originatorName: originator,
    originatorAccount: originator,
    beneficiaryName: beneficiary,
    beneficiaryAccount: beneficiary,
    amount,
    asset: 'XLM',
  })
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(payload)))
  return new Uint8Array(digest)
}

async function main() {
  await assertTestnetRpc(RPC_URL)
  say(`✓ RPC ${RPC_URL} confirmed on testnet`)
  say(`Seeding ComplyRail contract ${contractId}`)
  const vaspA = seed.vaspA ? Keypair.fromSecret(seed.vaspA) : Keypair.random()
  const vaspB = seed.vaspB ? Keypair.fromSecret(seed.vaspB) : Keypair.random()
  const beneficiary = seed.beneficiary ? Keypair.fromSecret(seed.beneficiary) : Keypair.random()
  seed.vaspA = vaspA.secret()
  seed.vaspB = vaspB.secret()
  seed.beneficiary = beneficiary.secret()
  seed.vaspAAddress = vaspA.publicKey()
  seed.vaspBAddress = vaspB.publicKey()
  seed.beneficiaryAddress = beneficiary.publicKey()
  saveSeed()

  await Promise.all([admin, thresholdAdmin, vaspA, vaspB, beneficiary].map((k) => fund(k.publicKey())))
  say(`✓ Funded demo accounts with Friendbot`)

  if (done('vasps')) {
    say(`↷ Skipped VASP registration (already done) — A ${vaspA.publicKey()}, B ${vaspB.publicKey()}`)
  } else {
    await call(admin, 'register_vasp', {
      address: vaspA.publicKey(), name: 'Demo VASP A (Lagos)', jurisdiction: 'NG',
      public_key: randomBytes(32), expires_at: undefined,
    }, `Registered Demo VASP A (NG) ${vaspA.publicKey()}`)
    await call(admin, 'register_vasp', {
      address: vaspB.publicKey(), name: 'Demo VASP B (London)', jurisdiction: 'GB',
      public_key: randomBytes(32), expires_at: undefined,
    }, `Registered Demo VASP B (GB) ${vaspB.publicKey()}`)
    markDone('vasps')
  }

  if (done('thresholds')) {
    say(`↷ Skipped thresholds (already set)`)
  } else {
    await call(thresholdAdmin, 'set_threshold', { asset: xlmSac, jurisdiction: 'NG', amount: 50n * XLM }, 'Threshold XLM / NG = 50')
    await call(thresholdAdmin, 'set_threshold', { asset: xlmSac, jurisdiction: '*', amount: 100n * XLM }, 'Threshold XLM / * (fallback) = 100')
    markDone('thresholds')
  }

  const pay = (from, to, amount, label) =>
    call(from, 'submit_payment', {
      from_vasp: from.publicKey(), to_vasp: to.publicKey(), beneficiary: beneficiary.publicKey(), asset: xlmSac, amount,
    }, label)

  // 1. Below threshold -> settles instantly.
  let p1 = seed.payments?.p1
  if (done('payment1')) {
    say(`↷ Skipped payment #${p1} (already submitted)`)
  } else {
    p1 = await pay(vaspA, vaspB, 20n * XLM, 'Payment A→B 20 XLM (below NG threshold, settles instantly)')
    seed.payments = { ...seed.payments, p1 }
    markDone('payment1')
  }

  // 2. Above threshold -> attest -> release.
  let p2 = seed.payments?.p2
  if (done('payment2')) {
    say(`↷ Skipped payment #${p2} (already attested and released)`)
  } else {
    p2 = await pay(vaspA, vaspB, 75n * XLM, 'Payment A→B 75 XLM (held for Travel Rule)')
    seed.payments = { ...seed.payments, p2 }
    saveSeed()
    await call(vaspA, 'submit_attestation', {
      payment_id: p2, attestation_hash: await ivmsHash(p2, 'Adaeze Okafor', 'James Carter', '75'), ivms_version: IVMS101_VERSION,
    }, `Attestation for payment #${p2}`)
    await call(vaspB, 'release_payment', { payment_id: p2, caller: vaspB.publicKey() }, `Released payment #${p2}`)
    markDone('payment2')
  }

  // 3. Above threshold -> rejected -> refunded.
  let p3 = seed.payments?.p3
  if (done('payment3')) {
    say(`↷ Skipped payment #${p3} (already rejected and refunded)`)
  } else {
    p3 = await pay(vaspA, vaspB, 60n * XLM, 'Payment A→B 60 XLM (held for Travel Rule)')
    seed.payments = { ...seed.payments, p3 }
    saveSeed()
    await call(vaspB, 'reject_payment', {
      payment_id: p3, caller: vaspB.publicKey(), reason: 'Beneficiary name mismatch (demo)',
    }, `Rejected payment #${p3} (refunded to VASP A)`)
    markDone('payment3')
  }

  // 4. GB origin uses the "*" fallback (100) -> attested, left awaiting release.
  let p4 = seed.payments?.p4
  if (done('payment4')) {
    say(`↷ Skipped payment #${p4} (already attested, awaiting release)`)
  } else {
    p4 = await pay(vaspB, vaspA, 150n * XLM, 'Payment B→A 150 XLM (held via * fallback rule)')
    seed.payments = { ...seed.payments, p4 }
    saveSeed()
    await call(vaspB, 'submit_attestation', {
      payment_id: p4, attestation_hash: await ivmsHash(p4, 'James Carter', 'Adaeze Okafor', '150'), ivms_version: 'IVMS101.2023',
    }, `Attestation for payment #${p4} (awaiting release by VASP A)`)
    markDone('payment4')
  }

  say(`Done. Payments: #${p1} released, #${p2} attested+released, #${p3} rejected, #${p4} pending release.`)
  say(`Contract: ${explorer}/contract/${contractId}`)

  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Testnet demo data\n\n${log.map((l) => `- ${l}`).join('\n')}\n`)
  }
}

// Only run when executed directly, so the guard can be imported by tests.
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
