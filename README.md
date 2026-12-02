# RFC Switchboard

[Open the switchboard](https://chongqianli7.github.io/rfc-switchboard-genlayer/) · [Contract](https://explorer-studio.genlayer.com/address/0x70Eac47E67845216f446E31d463B4dB1270Ee6fF)

RFC Switchboard is a versioned standards pointer for technical documentation and SDK release teams. A maintainer locks the current RFC and an independent reviewer. Changing the pointer requires matching evidence from both official RFC Editor records, a signature from the designated reviewer, and an unchanged base revision. Other tools can consume the finalized lane pointer and revision directly using the contract's view method.

## Workflow

1. Visitors read the published examples or look up a migration ID. They can open the two RFC Editor JSON records and decision receipt.
2. A maintainer connects an EIP-1193 wallet on Stable Studionet and opens a named lane with an initial RFC and a different reviewer wallet. The maintainer proposes a candidate.
3. The reviewer signs verification. GenLayer validators independently read the fixed RFC Editor endpoints, classify the relationship and agree on the normalized verdict.
4. Direct obsolescence atomically sets the active RFC, increases the revision and marks the ticket APPLIED. An update-only or unrelated citation is BLOCKED and preserves the old pointer. Proposals against an older revision cannot overwrite the pointer.

A lane is keyed by lowercase maintainer address and lane name. Its initial reference is a user-chosen baseline. The compatibility of a particular implementation and indirect transitive links are outside the transition rule. The source is RFC Editor metadata, and historical decisions reflect the metadata observed during their consensus execution.

## Development and verification

Requires Node.js 22+, Python 3 and Stable Studionet 61999. SDK dependencies are pinned. The transitive `ws` package, brought in by `genlayer-js → viem` and shared with `isows`, is locked through an npm override to 8.23.1. The maintainer advisory [GHSA-37g9-w4hg-h9qr](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr) identifies 8.23.0 as the first patched 8.x release. Check the installed resolution with `npm ls ws` and the active advisories with `npm audit`.

```sh
npm ci
npm test
npm run build
npm run verify
```

Production output is `dist/`. Wallet discovery prefers EIP-6963 and falls back to compatible injected wallets. The browser signs through the selected provider. Use `npm run build:demo` for separate `dist-demo/` output with in-memory test accounts and the Studio test faucet. Do not publish that directory.

`node scripts/live.mjs evidence/fresh-script.json` deploys a new contract and exercises the scripted workflow with temporary wallets. It writes a deployment config on success. The browser runner `node scripts/browser.mjs evidence/fresh-browser.json` uses separate production and demo servers, defaulting to ports 4173 and 4174 respectively, and a Chromium binary supplied via `SWITCHBOARD_CHROME` or `SWITCHBOARD_CHROME_CHANNEL`.

[Script transactions and readbacks](evidence/script.json) · [Official GenVM lint](evidence/lint.txt)

See [acceptance evidence](evidence/README.md) for the live browser workflow, release/hold examples, timeout rehearsal, and desktop and mobile-width captures.
