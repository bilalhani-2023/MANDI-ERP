# MANDI media P0 policy

Local storage only, per-company authorization and database. Never upload business content externally. Validate bounded input before short atomic storage operations. Limit concurrent multipart admissions. Generate derived previews at ingestion, preserve originals; never regenerate previews on GET. Old images remain readable without bulk destructive migration. Future attachment changes must follow the same limits, isolation and authorization. No release approval until actual concurrent upload, search, inventory and ledger regression, 405/1000/10000 synthetic item benchmarks and Windows security gates pass.

This initial patch does not yet implement JPEG resizing, all legacy read-path validation removal, promotion outside locks, cross-path upload admission, deduplication, progress UX or full attachment coverage. These are mandatory remaining work, not passed tests.
