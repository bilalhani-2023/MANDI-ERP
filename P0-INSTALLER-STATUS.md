# P0.4 — full package staging foundation
Base: d71f79f, successful Windows run 47553359381. P0.3 acceptance gaps remain.
- Reuse MANDIUP1 signed manifest, streamed payload and slot integrity checks for explicit app-full packages. Backend apply remains backend-only by default and rejects full packages.
- Full package includes Electron executable, resources/app.asar, modified backend and runtime. No external activation coordinator or installed shell replacement yet; no full-app import button enabled.
- CI stages a real win-unpacked package with ephemeral key and launches staged app at its unchanged shell version. This is not a two-release update test. Test records diagnostic timings and test process RSS only.
- Explicit guarded journal replica repair utility, not yet exposed through production UI. No selection of divergent valid replica, no missing-guard fallback.
- Pin Electron and electron-builder to existing lockfile versions. Preserve NSIS config, paths, and shortcuts.
- Public key build path retained; key rotation, offline signing operations, Windows certificate, actual isolated offline operation, distinct versions, full recovery and long-duration performance remain open.
- Permanent risks: ENGINEERING-RISKS.md. No production authorization.
