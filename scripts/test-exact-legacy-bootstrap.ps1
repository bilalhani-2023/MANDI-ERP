# Exact historical installer acceptance on a fresh Windows Actions runner.
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'CI only' }
$work=Join-Path $env:RUNNER_TEMP 'mandi-exact-bootstrap'
New-Item -ItemType Directory $work | Out-Null
$zip=Join-Path $work 'original.zip'
# GitHub token exists only in runner; curl strips Authorization on cross-origin redirects.
curl.exe --fail --silent --show-error --location -H "Authorization: Bearer $env:GH_TOKEN" -H "Accept: application/vnd.github+json" -o $zip 'https://api.github.com/repos/bilalhani-2023/MANDI-ERP/actions/artifacts/15947111532/zip'
if($LASTEXITCODE -ne 0){throw 'Historical artifact unavailable; do not substitute rebuilt binaries'}
if((Get-FileHash $zip -Algorithm SHA256).Hash.ToLower() -ne '01a2f8f08e816cf23ff9e5e88edfcd1a2ea9e62b9698e32eff306749f1687d2f'){throw 'Historical archive digest mismatch'}
$original=Join-Path $work 'original'
Expand-Archive -LiteralPath $zip -DestinationPath $original
$setup=@(Get-ChildItem $original -Recurse -File -Filter 'MANDI-ERP-Setup.exe')
if($setup.Count -ne 1){throw 'Expected exact historical installer'}
$sum=@(Get-ChildItem $original -Recurse -File -Filter 'SHA256SUMS.txt')
if($sum.Count -ne 1){throw 'Historical installer digest missing'}
$expected=(Get-Content $sum[0].FullName -Raw).Trim().Split(' ')[0]
if((Get-FileHash $setup[0].FullName -Algorithm SHA256).Hash.ToLower() -ne $expected.ToLower()){throw 'Historical installer digest mismatch'}
$dest=Join-Path $env:LOCALAPPDATA 'MANDI ERP Data\Data'
$profile=Join-Path $env:APPDATA 'MANDI ERP'
if((Test-Path $dest) -or (Test-Path $profile)){throw 'Fresh isolated runner required'}
function Run-Setup($file,$update){
 $arg=@('/S');if($update){$arg+='--updated'}
 $p=Start-Process -FilePath $file -ArgumentList $arg -PassThru
 if(!$p.WaitForExit(300000) -or $p.ExitCode -ne 0){throw 'Setup failed'}
}
$link=Join-Path ([Environment]::GetFolderPath('Desktop')) 'MANDI ERP.lnk'
$start=Join-Path ([Environment]::GetFolderPath('Programs')) 'MANDI ERP.lnk'
$wsh=New-Object -ComObject WScript.Shell
function Target{
 if(!(Test-Path $link) -or !(Test-Path $start)){throw 'Shortcut missing'}
 $a=$wsh.CreateShortcut($link).TargetPath
 if($a -ne $wsh.CreateShortcut($start).TargetPath -or !(Test-Path $a)){throw 'Shortcut mismatch'}
 return $a
}
function Probe($target,$name){
 $env:MANDI_CI_PROBE_FILE=Join-Path $work "$name.json"
 $p=Start-Process -FilePath $target -ArgumentList '--mandi-ci-probe' -PassThru
 if(!$p.WaitForExit(180000) -or $p.ExitCode -ne 0 -or !(Test-Path $env:MANDI_CI_PROBE_FILE)){throw "Startup failed: $name"}
 $r=Get-Content $env:MANDI_CI_PROBE_FILE -Raw | ConvertFrom-Json
 if(!$r.windowCreated -or $r.port -ne 15986 -or $r.dataPath -ne $dest -or $r.profile -ne $profile){throw 'Application identity changed'}
 return $r
}
Run-Setup $setup[0].FullName $false
$target=Target
$first=Probe $target 'legacy'
if($first.version -ne '0.6.9'){throw 'Wrong historical version'}
$install=Split-Path $target
$oldBackend=Join-Path $work 'old-backend'
Copy-Item (Join-Path $install 'resources\ManagerServer') $oldBackend -Recurse
$evidence=Join-Path (Get-Location) 'bootstrap-evidence'
New-Item -ItemType Directory -Force $evidence | Out-Null
$identity=[ordered]@{artifactId=15947111532;run=47553359381;commit='d71f79fed32264fc7da4dbb0a564000f99e2b70d';installerSha256=$expected.ToLower();shellExeSha256=(Get-FileHash $target).Hash.ToLower();appAsarSha256=(Get-FileHash (Join-Path $install 'resources\app.asar')).Hash.ToLower();backendSha256=(Get-FileHash (Join-Path $oldBackend 'ManagerServer.exe')).Hash.ToLower()}
$identity | ConvertTo-Json | Set-Content (Join-Path $evidence 'legacy-executable-hashes.json')
$identity | ConvertTo-Json | Write-Host
$business=Join-Path $dest 'Businesses'
if((Test-Path $business) -and @(Get-ChildItem $business -Force).Count -ne 0){throw 'Unexpected existing business'}
New-Item -ItemType Directory -Force $business | Out-Null
Copy-Item 'bootstrap-ci-inputs/Businesses/*' $business
$config=Join-Path $profile 'config.json'
@{dataPath=$dest;mandiCiSetting='exact-original-bootstrap'} | ConvertTo-Json | Set-Content -Encoding utf8 $config
$settingsHash=(Get-FileHash $config).Hash
$before=Probe $target 'legacy-data'
if($before.version -ne '0.6.9'){throw 'Historical state unexpected'}
$baseline=Join-Path $work 'before-accounting.json'
node Tests/mandi-installed-accounting.test.cjs $oldBackend $dest $baseline
if($LASTEXITCODE -ne 0){throw 'Historical accounting snapshot failed'}
Run-Setup (Resolve-Path 'bootstrap-ci-inputs/MANDI-ERP-Setup.exe').Path $true
if((Target) -ne $target){throw 'Shortcut target changed'}
$newBackend=Join-Path (Split-Path $target) 'resources\ManagerServer'
$stale=Probe $target 'before-migration'
if($stale.shellVersion -ne '0.6.10' -or !$stale.buildIdentity.updateBlocked){throw 'Stale-state detection failed'}
node Tests/mandi-bootstrap-exact.test.cjs (Join-Path $profile 'Updates') $dest $oldBackend $newBackend (Join-Path $evidence 'migration-proof.json')
if($LASTEXITCODE -ne 0){throw 'Explicit migration failed'}
$after=Probe $target 'after-migration'
if($after.version -ne '0.6.10' -or $after.buildIdentity.updateBlocked -or $after.shellVersion -ne '0.6.10'){throw 'Migrated version not active'}
if((Get-FileHash $config).Hash -ne $settingsHash -or (Target) -ne $target){throw 'Settings or shortcut changed'}
node Tests/mandi-installed-accounting.test.cjs $newBackend $dest (Join-Path $work 'after-accounting.json') $baseline
if($LASTEXITCODE -ne 0){throw 'Post-bootstrap accounting mismatch'}
@{status='passed-exact-original-direct-bootstrap';identity=$identity;version=$after.version;shortcutPreserved=$true;settingsPreserved=$true;accountingPreserved=$true;limitations='Unsigned CI installer and ephemeral migration key; external CI migration invocation, not production handoff or online INV-01 update.'} | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $evidence 'acceptance.json')
