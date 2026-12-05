# P0.4 — full package staging foundation
Base: d71f79f, successful Windows run 47553359381. P0.3 acceptance gaps remain.
- Reuse MANDIUP1 signed manifest, streamed payload and slot integrity checks for explicit app-full packages. Backend apply remains backend-only by default and rejects full packages.
- Full package includes Electron executable, resources/app.asar, modified backend and runtime. No external activation coordinator or installed shell replacement yet; no full-app import button enabled.
- CI stages a real win-unpacked package with ephemeral key and launches staged app at its unchanged shell version. This is not a two-release update test. Test records diagnostic timings and test process RSS only.
- Explicit guarded journal replica repair utility, not yet exposed through production UI. No selection of divergent valid replica, no missing-guard fallback.
- Pin Electron and electron-builder to existing lockfile versions. Preserve NSIS config, paths, and shortcuts.
- Public key build path retained; key rotation, offline signing operations, Windows certificate, actual isolated offline operation, distinct versions, full recovery and long-duration performance remain open.
- Permanent risks: ENGINEERING-RISKS.md. No production authorization.

## P0.4 second batch
- Standard NSIS in-place upgrade acceptance added: actual 0.6.9 / 0.6.10 / 0.6.11 shell builds and distinct backend assembly versions, native accounting snapshots on copies of real synthetic businesses, real config and both shortcuts. This direct CI invocation is NOT signed in-app activation. The existing update state may still report the old backend version; explicitly recorded as unresolved migration risk.
- Guarded journal repair integrated at exclusive startup. Ambiguous divergent replicas and missing guard still fail closed.
- ADR-004 records standard NSIS approach. No extra runtime, no production authorization, no main merge.

## P0.4 runtime packaging failure analysis
Run 47554999258 passed baseline, C#/JS/Python, journal repair, native accounting comparison, NSIS build and installed smoke/uninstall. Full application staging failed at inspect with `Incomplete package`. Prior list required obsolete `chrome_elf.dll`; Electron 44 Windows distribution is reported not to ship it (https://github.com/electron/electron/issues/54614). Replaced that runtime assumption with resources.pak and ffmpeg.dll plus existing icudtl.dat/executable/asar/backend requirements; missing paths and byte count now explicit. All manifest entries still verified individually and extra entries rejected. Real staging retest remains required.

## P0.4 packaging diagnosis — evidence gate
Historical run 47554999258 did not print actual win-unpacked file inventory or manifest length; its generic error alone cannot prove which condition failed. The proposed obsolete chrome_elf.dll cause is not yet confirmed. New diagnostics record the actual built inventory, compare historical and current FULL_FILES, verify signed manifest metadata, reconcile header/envelope/payload lengths against the actual package, and compare every source path and file size to manifest. Diagnostic evidence is preserved separately even if acceptance fails. Existing security checks and all regressions remain mandatory. Added truncation/trailing-byte tests. Node.js action runtime and Protobuf warnings entered in permanent risks R13–R15; no schema changes or warning suppression in this scope.

Run 47556200238 passed; observed missing chrome_elf.dll, zero package byte difference and direct NSIS two-upgrade accounting equality. Hybrid signed index and resumable download transport now added (backend only), pending tests. Full activation, production bootstrap and distribution remain gated.

Added build identity, stale-journal activation guard and offline release staging. Production bootstrap migration, actual legacy installed build identification and live HTTPS distribution still open. New regression tests and real NSIS identity assertions pending CI.

Exact artifact bootstrap acceptance job and guarded explicit version migration implemented; CI evidence pending. No production release.

Added read-only installed hash helper and actual Electron first-launch bootstrap gate. No authorized bootstrap resources embedded in current installer, no production activation. Startup tests added; historical acceptance pending.
