# Stable Studionet acceptance

Chain ID 61999. The [deployment configuration](../public/deployment.json) links the active contract, deployment transaction and public samples. [Official GenVM lint](lint.txt) passed using the source dependency declared by the deployed contract. The verifier checks its SHA-256 and compares the deployment payload byte for byte against the repository source.

| Path | Signer | Evidence |
| --- | --- | --- |
| Script | Two independently generated temporary SDK wallets | [Deployment, eight successes and three expected rejections](script.json) |
| Browser | Two in-memory Demo wallets in a separate browser build | [Three distinct signed transactions, roles and latest-final results](browser.json) |
| Browser rehearsal | Temporary SDK wallet in the browser | [Earlier matched receipt and capture limitation](browser-rehearsal.json) |

The eight scripted successes include deployment and both decision writes. RFC 9110 formally obsoletes RFC 7231, so the HTTP semantics pointer advances to RFC 9110. RFC 9110 only updates RFC 3864, so the second ticket stays blocked and the header registry pointer stays at RFC 3864. Three permission and replay checks finalize with execution errors: unauthorized reviewer, repeat verification, and a proposal from a stale lane revision. Local isolated host tests cover missing data, service errors, inconsistent source records, and validator disagreement.

The published site was checked at [1440 × 1000](public-1440.png) and [390 × 844](public-390.png) with Chromium. Both official cases and the decision receipt loaded without a wallet. No horizontal overflow was detected. The wallet dialog is present and the production bundle excludes the Demo wallet module and controls. The browser harness relayed genuine HTTP responses through the test environment's egress. The published site stays configured to use the normal Studio RPC. Physical mobile devices and real MetaMask or OKX extension signatures were not tested.

Use `npm run verify` for a read-only confirmation of deployment, finalized receipts and current latest-final state.
