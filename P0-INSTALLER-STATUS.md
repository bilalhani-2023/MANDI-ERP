# P0 status — installer baseline verified, updater development
Baseline run 47550413941 passed installation, startup, shortcut and marker preservation on uninstall.
This commit adds local signed backend-only full packages, versioned slots, preflight against copied data, atomic active state, and an Arabic desktop settings entry. It does not update Electron itself.
Production public key is deliberately absent; packages fail closed until a trusted key is embedded. CI fixture keys are ephemeral.
Not yet accepted: actual installed three-version accounting scenario, safe recovery after live activation, crash recovery, backup retention, UI progress, authenticated release distribution, production signing, full shell updates. The fixture tests do not substitute for real accounting data tests. No production release.
