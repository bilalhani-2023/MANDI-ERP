param([string]$Installer,[string]$Work)
$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne 'true'){throw 'CI only'}
$trust=Get-Content (Join-Path $Work 'trust.json') -Raw | ConvertFrom-Json
$kits=Join-Path ([Environment]::GetEnvironmentVariable('ProgramFiles(x86)')) 'Windows Kits\10\bin'
$tool=@(Get-ChildItem $kits -Recurse -File -Filter signtool.exe | Where-Object {$_.Directory.Name -eq 'x64'} | Sort-Object FullName -Descending | Select-Object -First 1)
if($tool.Count -ne 1){throw 'Windows SDK SignTool not found'}
& $tool[0].FullName sign /fd SHA256 /s My /sha1 $trust.thumbprint $Installer
if($LASTEXITCODE -ne 0){throw 'Internal Authenticode signing failed'}
& $tool[0].FullName verify /pa /v $Installer
if($LASTEXITCODE -ne 0){throw 'Authenticode verify failed'}
$sig=Get-AuthenticodeSignature -LiteralPath $Installer
if($sig.Status -ne 'Valid' -or !$sig.SignerCertificate){throw 'Windows rejected signature'}
$sha=[Security.Cryptography.SHA256]::Create()
try{$actual=[BitConverter]::ToString($sha.ComputeHash($sig.SignerCertificate.RawData)).Replace('-','')}finally{$sha.Dispose()}
if($actual -ne $trust.certificateSha256){throw 'Wrong publisher'}
Write-Host "PASS development Authenticode signature: $actual"
