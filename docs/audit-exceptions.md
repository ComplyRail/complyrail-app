# Accepted npm audit exceptions

CI runs `npm audit --omit=dev --audit-level=high` in the `lint-and-type` job. Every
high or critical advisory in a production dependency must either be fixed or be
recorded here. See [CONTRIBUTING.md](../CONTRIBUTING.md#8-dependency-audit-and-accepted-exceptions)
for the process.

## How to add an exception

Copy the template below into the table, one row per advisory, and open the PR that
needs it. Exceptions are reviewed with that PR and must be revisited by the review
date (at most 90 days out).

| Field | Meaning |
|---|---|
| Advisory | GHSA or CVE identifier from `npm audit` |
| Package | Affected package and the vulnerable version range |
| Severity | `high` or `critical` |
| Accepted on | Date the exception was reviewed (YYYY-MM-DD) |
| Review by | Date to revisit the exception (YYYY-MM-DD, max 90 days) |
| Owner | GitHub handle accountable for the follow-up |
| Reason / mitigation | Why the advisory is accepted and what limits the risk |
| Tracking issue | Issue that will remove the exception |

## Current exceptions

| Advisory | Package | Severity | Accepted on | Review by | Owner | Reason / mitigation | Tracking issue |
|---|---|---|---|---|---|---|---|
| _none_ | | | | | | | |
