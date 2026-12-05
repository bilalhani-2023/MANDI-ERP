# Historical executable verification only. Never run on a user's computer.
$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne 'true' -or !$env:RUNNER_TEMP){throw 'Isolated Actions runner required'}
$work=Join-Path $env:RUNNER_TEMP 'mandi-original-identity'
New-Item -ItemType Directory $work | Out-Null
$evidence=Join-Path (Get-Location) 'legacy-identity-evidence'
New-Item -ItemType Directory -Force $evidence | Out-Null
$zip=Join-Path $work 'original.zip'
curl.exe --fail --silent --show-error --location -H "Authorization: Bearer $env:GH_TOKEN" -H "Accept: application/vnd.github+json" -o $zip 'https://api.github.com/repos/bilalhani-2023/MANDI-ERP/actions/artifacts/15947111532/zip'
if($LASTEXITCODE -ne 0){throw 'Exact historical artifact download failed'}
$archiveHash=(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLower()
if($archiveHash -ne '01a2f8f08e816cf23ff9e5e88edfcd1a2ea9e62b9698e32eff306749f1687d2f'){throw 'Historical archive digest mismatch'}
$original=Join-Path $work 'original'
Expand-Archive -LiteralPath $zip -DestinationPath $original
$setup=@(Get-ChildItem $original -Recurse -File -Filter 'MANDI-ERP-Setup.exe')
$sums=@(Get-ChildItem $original -Recurse -File -Filter 'SHA256SUMS.txt')
if($setup.Count -ne 1 -or $sums.Count -ne 1){throw 'Expected installer and original checksum'}
$expectedInstaller=(Get-Content -LiteralPath $sums[0].FullName -Raw).Trim().Split(' ')[0]
$installerHash=(Get-FileHash -LiteralPath $setup[0].FullName -Algorithm SHA256).Hash
if($installerHash -ne $expectedInstaller){throw 'Historical installer hash mismatch'}
# Match the user's all-users Program Files installation, not a per-user substitute.
$expectedRoot=Join-Path $env:ProgramFiles 'MANDI ERP'
if(Test-Path -LiteralPath $expectedRoot){throw 'Runner is not clean'}
$proc=Start-Process -FilePath $setup[0].FullName -ArgumentList @('/S','/allusers') -PassThru
if(!$proc.WaitForExit(300000) -or $proc.ExitCode -ne 0){throw 'Historical installer failed'}
$wsh=New-Object -ComObject WScript.Shell
$links=@([Environment]::GetFolderPath('CommonDesktopDirectory'),[Environment]::GetFolderPath('Desktop')) | ForEach-Object {Join-Path $_ 'MANDI ERP.lnk'}
$targets=@($links | Where-Object {Test-Path -LiteralPath $_} | ForEach-Object {$wsh.CreateShortcut($_).TargetPath} | Select-Object -Unique)
if($targets.Count -ne 1){throw 'Could not identify a unique installed shortcut target'}
$exe=$targets[0]
$root=Split-Path $exe -Parent
$files=@(
 @{name='MANDI ERP.exe';file=$exe;expected='2BB99C491420ACEA5FED20891452F6259C5EBEC81EF366CC3D2CDEC66F06FC07'},
 @{name='ManagerServer.exe';file=(Join-Path $root 'resources\ManagerServer\ManagerServer.exe');expected='88B77DAB715E329BA82A3C53E9C50AD311AA07FC35A06129427A41F7B0253BDC'},
 @{name='app.asar';file=(Join-Path $root 'resources\app.asar');expected='2F2D45C356B39FE00B16BAB91BAE076FA17407C778719B64D4B37E0B5B9987CD'}
)
$results=@(foreach($entry in $files){
 if(!(Test-Path -LiteralPath $entry.file -PathType Leaf)){throw "Missing installed file: $($entry.name)"}
 $actual=(Get-FileHash -LiteralPath $entry.file -Algorithm SHA256).Hash
 [ordered]@{name=$entry.name;expected=$entry.expected;actual=$actual;match=($actual -eq $entry.expected)}
})
$allMatch=@($results | Where-Object {!$_.match}).Count -eq 0
$pathMatch=$root -eq $expectedRoot
$version=(Get-Item -LiteralPath $exe).VersionInfo.ProductVersion
$report=[ordered]@{artifactId=15947111532;runId=47553359381;commit='d71f79fed32264fc7da4dbb0a564000f99e2b70d';archiveSha256=$archiveHash;installerSha256=$installerHash;installationPath=$root;pathMatch=$pathMatch;productVersion=$version;files=$results;allHashesMatch=$allMatch;scope='Exact historical installer comparison only. No application launch, no accounting files accessed, no upgrade authorization.'}
$report | ConvertTo-Json -Depth 6 | Set-Content -Encoding utf8 (Join-Path $evidence 'legacy-identity-comparison.json')
$report | ConvertTo-Json -Depth 6 | Write-Host
if(!$allMatch){throw 'Installed fingerprints do not match historical artifact'}
if(!$pathMatch){throw 'Historical installer path differs from requested Program Files path'}
