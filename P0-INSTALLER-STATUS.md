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
