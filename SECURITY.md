# Security Policy

## Reporting a Vulnerability

Please do **not** open a public issue, pull request, or discussion for security
problems. Report them privately through GitHub's private vulnerability
reporting:

1. Go to the [Security tab](https://github.com/ComplyRail/complyrail-app/security)
   of this repository.
2. Click **Report a vulnerability** and fill in the advisory form.

Private vulnerability reporting is enabled on this repository, so your report is
visible only to the maintainers. If you cannot use GitHub advisories, email
**security@complyrail.example** with the details.

Please include:

- A description of the issue and its impact
- Steps to reproduce (proof-of-concept, transaction hash, or request/response)
- Affected component (dashboard, Soroban contract, audit indexer, client package)
- Any suggested fix or mitigation

Do not include real user data, private keys, or secrets in your report.

## Supported Versions

Only the latest release on `main` receives security fixes.

| Version | Supported |
| ------- | --------- |
| `main` (latest) | ✅ |
| Older commits / forks | ❌ |

## Response Times

| Stage | Target |
| ----- | ------ |
| Acknowledgement of report | within 3 business days |
| Initial assessment and severity triage | within 7 business days |
| Fix or mitigation plan for confirmed issues | within 30 days |
| Public disclosure (coordinated) | within 90 days of the report |

We will keep you updated as the report progresses and credit reporters in the
advisory unless you ask to remain anonymous.

## Scope

In scope: this repository's dashboard, Soroban contract in `contracts/`, audit
indexer, and `packages/complyrail-client`.

Out of scope: vulnerabilities in third-party dependencies (report those
upstream), testnet-only deployment configuration, and issues requiring
compromised maintainer or wallet credentials.
