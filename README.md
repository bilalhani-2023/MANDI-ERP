# MANDI ERP

Private internal development repository. The verified source snapshot is `MANDI-ERP-UPDATE-FOUNDATION.zip` (SHA-256 `f70a42dca11c5e0462fcb53cb0fa888a748a0b7f00ed5670084ee11a6874fb16`), based on Manager upstream commit [`9d7dee5a3843bca190356ddfe519cec826f6f7fc`](https://github.com/managerhq/Manager/commit/9d7dee5a3843bca190356ddfe519cec826f6f7fc). The archive contains 3,993 source files and 13 additional development files. It is not a verified production release or a Windows installer.

The source import is complete only when `SOURCE-IMPORT.json` and the `Source/` directory exist and the import workflow succeeds. The original license is retained as `Source/LICENSE.md`. Do not upload live accounting databases, credentials, or customer data. Windows build, accounting tests and the executable updater remain separate acceptance gates.

## Local development (PM-008)

See [دليل التطوير المحلي](docs/LOCAL-DEVELOPMENT.md). Use `pwsh -NoProfile -File scripts/start-local-development.ps1` on a clean authorized checkout. The local synthetic data directory is separate from Codespaces and production. No installer or deployment is created.
