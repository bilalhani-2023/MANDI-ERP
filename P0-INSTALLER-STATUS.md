# P0.2 — safety transaction hardening
Development only. Baseline installer run 47550413941 remains the reference; NSIS, shortcut, paths unchanged.
- Eight named phases; committed pointer changes only after health evidence; interrupted pre-live operations abort or resume pending activation; interrupted live health blocks automatic downgrade. No accounting data rollback.
- Signed manifests retained and verified before updated slot startup; original bundled executable still needs signed baseline manifest.
- Async data copy/hash and slot retention, disk estimate includes package/stage/two logical data copies/reserve. Existing slots already consume free space. Actual allocation, junction handling, backup retention, physical crash durability need further work.
- Compatibility is deliberately conservative byte equality of isolated copy before/after clean candidate shutdown and live read during startup. This is NOT a schema or accounting semantic proof; normal housekeeping may reject a valid update. No production approval.
- Renderer probe checks hidden local page content; no semantic UI assertion yet. Real installed accounting tests, interrupted/live failure tests, production keys/rotation, distinct shell/backend/schema contract, shell updater, signed baseline, secure distribution and measured performance remain gates.
- Production signing key absent: signed package import fails closed. No final release.
