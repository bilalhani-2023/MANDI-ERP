# P0 media stability — second candidate

- New uploads are prepared outside the company lock. Promotion snapshots are read under the lock, prepared outside, then rechecked before writing. No accounting posting change.
- Primary preview version follows the promoted image. Legacy full validation is cached by exact SHA-256 identity in a bounded 2048-entry metadata cache; first reads and evicted entries still validate, at most two concurrent cache misses. Busy reads fail closed. No image payloads cached in memory.
- Existing originals retained. No bulk migration or deletion. No paid service or dependency added.
- JPEG preview encoding remains unimplemented: existing validator checks framing, not decoded pixels. PNG preview supports the existing subset. A reviewed cross-platform codec and actual resource tests remain mandatory. The read cache is not a persistent integrity index. Media logs cover rejected/cancelled/I/O upload operations only.
- No runtime or migration tests executed in this change. Codespaces access is not available through the repository connector. Do not approve P0 or resume visual work before isolated build, upgrade, concurrency and resource tests.
