# Read only: no accounting files, writes, network, or administrator rights.
$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('Desktop')
$link = Join-Path $desktop 'MANDI ERP.lnk'
if (!(Test-Path -LiteralPath $link)) { throw 'MANDI ERP desktop shortcut not found.' }
$shell = New-Object -ComObject WScript.Shell
$exe = $shell.CreateShortcut($link).TargetPath
if (!(Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Installed application not found.' }
if ((Split-Path $exe -Leaf) -ne 'MANDI ERP.exe') { throw 'Unexpected shortcut target.' }
$root = Split-Path $exe -Parent
$files = @($exe, (Join-Path $root 'resources\ManagerServer\ManagerServer.exe'), (Join-Path $root 'resources\app.asar'))
Write-Host "Application path: $root"
Write-Host "Application version: $((Get-Item -LiteralPath $exe).VersionInfo.ProductVersion)"
foreach ($file in $files) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing file: $file" }
    $hash = Get-FileHash -LiteralPath $file -Algorithm SHA256
    Write-Host "$((Split-Path $file -Leaf)): $($hash.Hash)"
}
