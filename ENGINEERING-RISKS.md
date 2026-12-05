# MANDI ERP engineering risk register (permanent)
Status: open unless evidence and independent review explicitly close a row. No production authorization.
| ID | Risk | Severity | Gate / evidence |
|---|---|---|---|
| R01 | Full installed application activation, including Electron and updater itself | Critical | Separate trusted coordinator outside running executable; three real versions, two updates; unchanged shortcut. P0.4 signed package staging plus direct standard NSIS upgrade acceptance added; in-app authorization and recovery coordinator remain open. |
| R02 | Accounting migration, rollback after live failure, and concurrent writers | Critical | Native semantic snapshots from distinct binaries; current data preserved; unmanaged writers excluded. P0.3 run 47553359381 same-binary comparison only. |
| R03 | Journal damage / abrupt power loss | Critical | Explicit guarded-replica repair and startup integration; divergent valid states, lost guard or total loss blocked; actual interruption tests pending. |
| R04 | Production signing and key rotation | Critical | Offline/managed signing service; pinned trusted root; signed versioned key policy, expiry/revocation and recovery tests; no private keys in repo/app; Authenticode certificate separate. |
| R05 | Offline operation and distribution | High | Local signed packages; verify installed runtime with network blocked; authenticated private release distribution optional, no GitHub credentials in client. |
| R06 | Renderer functional and native report verification | High | UI tests using actual business, reports, and accounting operations; not just HTTP/text readiness. |
| R07 | Long-lived data / performance | High | Repeated transactions, backups, updates, startup, CPU, process-tree RAM, latency baselines and agreed thresholds. P0.4 packaging and actual NSIS upgrade/startup timings are diagnostic only. |
| R08 | Dependencies and upstream licensing | High | Lockfile pinning; review CVEs, license obligations, SBOM, dependency upgrades as reviewed changes; retain notices. |
| R09 | CI integrity | High | Preserve original audit and tests, exact build evidence, distinct Windows acceptance; no release from green CI alone. |
| R10 | Legacy state and unsupported schema versions | High | Documented migration/recovery without resetting live accounting state. |
| R11 | Baseline executable authenticity | Critical | Signed baseline manifest or trusted Windows signature; production trust not configured. |
| R12 | Full application package compatibility | High | Current manifest supports narrow P0.3 contract only; separate source/target shell/runtime/schema support needed before activation. |

| R13 | GitHub Actions Node.js 20 runtime deprecation | Medium | Run 47554999258 warns checkout@v4/setup-dotnet@v4/setup-node@v4/setup-python@v5 forced onto Node 24. Review supported action releases, pin reviewed revisions and re-run entire Windows suite. Not an Electron runtime failure. No suppression. |
| R14 | Protobuf PBN0013 subtype declarations | High | Run 47554999258 flags generic GetObjectEndpoint inheritance for Payments, Receipts, JournalEntries, InventoryItems, InventoryTransfers, ProductionOrders, PurchaseInvoices and reports. Review actual wire contracts and persisted Protobuf compatibility; add round-trip and historical fixture tests before any ProtoInclude/tag changes. Do not silence warnings or blindly change tags. |
| R15 | Electron runtime payload completeness | High | Run 47554999258 failed generic Incomplete package. e380ec5 revised runtime list; chrome_elf.dll absence is a hypothesis until actual inventory proves it. Compare original and current required lists, manifest vs source and exact package length; retain diagnostics even on failure. |

| R16 | Online release distribution | Critical | Signed channel index and resumable transport added; real HTTPS host, authentication/entitlements, trusted production key, release publication, bootstrap and installed activation not proven. |

## Permanent decisions
- Existing NSIS app identity, shortcuts, and data/config paths stay fixed.
- Keep local loopback operation independent of GitHub, ChatGPT and cloud subscriptions. No required online check on boot.
- No private signing keys or access tokens in repository or installer.
- No accounting-data restoration over live records as routine rollback.
- No deletion or weakening of existing tests; every acceptance claim linked to run and artifact.
- No ERP feature work before operational acceptance; no main merge or production release until gates close.

## Identity and bootstrap gate
R10/R16 remain open: actual bundled identity is now measured, and stale journal blocks local/online activation without a reset. Build identity metadata is not a production signature. Signed, accounting-validated bootstrap migration still required.

Exact legacy bootstrap reference recorded. Narrow signed migration and exact-archive Windows acceptance added; historical artifact expires 2026-12-12. Production handoff, signing, local installed hashes and online activation remain unverified.

First-launch bootstrap wiring added with embedded authorization only. R01/R03/R10/R11/R16 stay open: exact installed identity before overwrite, signed packaging, interrupted NSIS recovery, durable migration, live activation and authenticated online delivery not yet proven.
