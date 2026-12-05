# P0 Windows installation and updates — work in progress
This is a development branch, not a production release. Main remains unchanged.
- Preserve existing Electron shell and locally built modified .NET server.
- Separate data: %LOCALAPPDATA%/MANDI ERP Data/Data; separate configuration: %APPDATA%/MANDI ERP. No automatic migration; no original Manager.io data path by default.
- Stable desktop/Start shortcuts; NSIS per-user installation; uninstall keeps user data.
- Installer output is unsigned until an authorized Windows signing certificate is configured.
- Acceptance gates still required: executable signed updates, trusted release distribution, update and interruption recovery, full accounting UI acceptance. Existing Python updater modifies source only.
