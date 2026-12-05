# ADR-004: Use standard NSIS in-place upgrade instead of bespoke full-app file replacement

Status: accepted direction, production activation gated.

The existing Electron/electron-builder NSIS identity is retained. Full app updates should invoke the same NSIS installer after authenticated package verification, graceful accounting shutdown, and explicit transaction handoff. NSIS performs the installation; do not implement a second copy/replace engine for installed Electron binaries. For local offline operation, signed local installer packages remain the first distribution path. Internet/GitHub/ChatGPT are not required at startup.

Before wiring the production action, validate actual upgrades of three different built releases via the same NSIS identity, compare native accounting snapshots, verify shortcut target and config preservation, and measure install/startup durations. Then integrate authenticated in-app handoff and explicit post-install health/rollback. A direct NSIS upgrade is not evidence of signed in-app activation. Old backend state, shell/backend version migration, interrupted installation and previous installer retention require explicit design and tests. Do not use an installer to downgrade accounting schema or restore older live data.

Use electron-builder's documented NSIS upgrade behavior (https://www.electron.build/docs/nsis/) and standard auto-update capabilities (https://www.electron.build/docs/features/auto-update/) where appropriate for later distribution. Do not add a private GitHub credential to the executable. No production keys or Windows certificate are configured. Avoid duplicating signing/verification and updater logic.
