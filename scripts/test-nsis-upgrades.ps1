# CI ONLY: Three distinct NSIS application builds, two real in-place upgrades.
# No credentials, no real business data, no installer handoff to end users.
$ErrorActionPreference = 'Stop'
$repoRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $repoRoot
if ($env:GITHUB_ACTIONS -ne 'true' -or !$env:RUNNER_TEMP) { throw 'This acceptance script is CI only' }
$desktopRoot=Join-Path $repoRoot 'Source\ManagerDesktop'
$serverProject=Join-Path $repoRoot 'Source\ManagerServer\ManagerServer.csproj'
$baselineSetup=(Resolve-Path (Join-Path $desktopRoot 'dist\MANDI-ERP-Setup.exe')).Path
$fixture=Join-Path $env:RUNNER_TEMP 'mandi-accounting-fixture'
if (!(Test-Path (Join-Path $fixture 'Businesses'))) { throw 'Missing native accounting fixture' }
$work=Join-Path $env:RUNNER_TEMP ('mandi-nsis-acceptance-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $work | Out-Null
$evidence=Join-Path $repoRoot 'evidence'
New-Item -ItemType Directory -Force $evidence | Out-Null
$desktopLink=Join-Path ([Environment]::GetFolderPath('Desktop')) 'MANDI ERP.lnk'
$startLink=Join-Path ([Environment]::GetFolderPath('Programs')) 'MANDI ERP.lnk'
$wsh=New-Object -ComObject WScript.Shell
$expectedData=Join-Path $env:LOCALAPPDATA 'MANDI ERP Data\Data'
$expectedProfile=Join-Path $env:APPDATA 'MANDI ERP'
$results=[System.Collections.Generic.List[object]]::new()
$target0=$null
$baseSnapshot=Join-Path $work 'baseline.json'
$settingsHash=$null
$baseBackendHash=$null
function Install-Setup([string]$file,[bool]$update) {
  $args=@('/S')
  if($update){$args+='--updated'}
  $sw=[Diagnostics.Stopwatch]::StartNew()
  $proc=Start-Process -FilePath $file -ArgumentList $args -PassThru
  if(!$proc.WaitForExit(300000)){throw 'NSIS install timed out'}
  if($proc.ExitCode -ne 0){throw "NSIS install failed: $($proc.ExitCode)"}
  return $sw.ElapsedMilliseconds
}
function Get-Target {
  if(!(Test-Path $desktopLink) -or !(Test-Path $startLink)){throw 'Expected shortcuts missing'}
  $target=$wsh.CreateShortcut($desktopLink).TargetPath
  $startTarget=$wsh.CreateShortcut($startLink).TargetPath
  if($target -ne $startTarget -or !(Test-Path $target)){throw 'Shortcut target mismatch'}
  return $target
}
function Invoke-Probe([string]$target,[string]$tag,[string]$shellVersion) {
  $env:MANDI_CI_PROBE_FILE=Join-Path $work ('probe-'+$tag+'.json')
  $sw=[Diagnostics.Stopwatch]::StartNew()
  $proc=Start-Process -FilePath $target -ArgumentList '--mandi-ci-probe' -PassThru
  if(!$proc.WaitForExit(180000)){throw "Probe timeout: $tag"}
  if($proc.ExitCode -ne 0 -or !(Test-Path $env:MANDI_CI_PROBE_FILE)){throw "Probe failed: $tag"}
  $json=Get-Content $env:MANDI_CI_PROBE_FILE -Raw | ConvertFrom-Json
  if(!$json.windowCreated -or $json.shellVersion -ne $shellVersion -or $json.port -ne 15986 -or $json.dataPath -ne $expectedData -or $json.profile -ne $expectedProfile){throw "Wrong runtime identity: $tag"}
  return @{probe=$json; elapsedMs=$sw.ElapsedMilliseconds}
}
function Compare-Accounting([string]$backendDir,[string]$output,[string]$baseline) {
  $args=@('Tests/mandi-installed-accounting.test.cjs',$backendDir,$expectedData,$output)
  if($baseline){$args+=$baseline}
  & node @args
  if($LASTEXITCODE -ne 0){throw 'Native installed accounting snapshot mismatch'}
}
function Build-Release([string]$version) {
  # Rebuild the existing backend with an actual distinct assembly version.
  $backend=Join-Path $desktopRoot 'ManagerServer'
  if(Test-Path $backend){Remove-Item -LiteralPath $backend -Recurse -Force}
  dotnet publish $serverProject -c Release -r win-x64 --self-contained true /p:PublishSingleFile=true "/p:Version=$version" -o $backend | Out-Host
  if($LASTEXITCODE -ne 0 -or !(Test-Path (Join-Path $backend 'ManagerServer.exe'))){throw 'Distinct backend publish failed'}
  Push-Location $desktopRoot
  try{
    npm version $version --no-git-tag-version --allow-same-version | Out-Host
    if($LASTEXITCODE -ne 0){throw 'CI version configuration failed'}
    node ../../scripts/stamp-build-identity.cjs | Out-Host
    if($LASTEXITCODE -ne 0){throw 'Build identity failed'}
    npm run dist -- "--config.directories.output=dist-$version" | Out-Host
    if($LASTEXITCODE -ne 0){throw 'Distinct Electron/NSIS build failed'}
    $setup=(Resolve-Path "dist-$version\MANDI-ERP-Setup.exe").Path
    return $setup
  }finally{Pop-Location}
}
try {
  # Prior smoke test uninstalled the base application. Reinstall into exactly the same NSIS identity.
  $elapsed=Install-Setup $baselineSetup $false
  $target0=Get-Target
  $first=Invoke-Probe $target0 'base-empty' '0.6.9'
  # Isolated test runner only, never overwrite existing accounting data.
  $businesses=Join-Path $expectedData 'Businesses'
  if(Test-Path $businesses){if(@(Get-ChildItem $businesses -Force).Count -ne 0){throw 'Refusing to overwrite existing business files'}}
  else{New-Item -ItemType Directory -Force $businesses | Out-Null}
  Get-ChildItem (Join-Path $fixture 'Businesses') -File | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $businesses -ErrorAction Stop
  }
  $config=Join-Path $expectedProfile 'config.json'
  @{dataPath=$expectedData;mandiCiSetting='persist-across-upgrades'} | ConvertTo-Json | Set-Content -Encoding utf8 $config
  $settingsHash=(Get-FileHash $config -Algorithm SHA256).Hash
  $base=Invoke-Probe $target0 'base-accounting' '0.6.9'
  $backendDir=Join-Path (Split-Path $target0) 'resources\ManagerServer'
  if($base.probe.backendDir -ne $backendDir){throw 'Unexpected backend selection'}
  Compare-Accounting $backendDir $baseSnapshot ''
  $baseBackendHash=(Get-FileHash (Join-Path $backendDir 'ManagerServer.exe') -Algorithm SHA256).Hash
  $priorHash=$baseBackendHash
  $priorSetupHash=(Get-FileHash $baselineSetup -Algorithm SHA256).Hash
  $results.Add([ordered]@{shell='0.6.9';backendHash=$baseBackendHash;setupHash=$priorSetupHash;installMs=$elapsed;startupMs=$base.elapsedMs;target=$target0})
  foreach($version in @('0.6.10','0.6.11')){
    $setup=Build-Release $version
    $setupHash=(Get-FileHash $setup -Algorithm SHA256).Hash
    if($setupHash -eq $priorSetupHash){throw 'Installer bytes did not change'}
    $elapsed=Install-Setup $setup $true
    $target=Get-Target
    if($target -ne $target0){throw 'NSIS created a different executable target'}
    $backendDir=Join-Path (Split-Path $target) 'resources\ManagerServer'
    $backendExe=Join-Path $backendDir 'ManagerServer.exe'
    $hash=(Get-FileHash $backendExe -Algorithm SHA256).Hash
    if($hash -eq $priorHash){throw 'Backend executable did not change'}
    $binaryVersion=[Diagnostics.FileVersionInfo]::GetVersionInfo($backendExe).ProductVersion
    if(!$binaryVersion.StartsWith($version)){throw "Unexpected backend binary version: $binaryVersion"}
    $actual=Invoke-Probe $target $version $version
    if($actual.probe.backendDir -ne $backendDir){throw 'Unexpected backend selected after upgrade'}
    if($actual.probe.buildIdentity.activeBackend -ne $version -or !$actual.probe.buildIdentity.updateBlocked){throw 'Stale state must be detected without unsafe reset'}
    if((Get-FileHash $config -Algorithm SHA256).Hash -ne $settingsHash){throw 'Actual desktop config changed'}
    if((Get-Content (Join-Path $expectedData 'ci-data-marker.txt') -Raw).Trim() -ne 'synthetic data'){throw 'Data marker lost'}
    if((Get-Content (Join-Path $expectedProfile 'ci-settings-marker.txt') -Raw).Trim() -ne 'synthetic settings'){throw 'Profile marker lost'}
    Compare-Accounting $backendDir (Join-Path $work ($version+'.json')) $baseSnapshot
    $results.Add([ordered]@{shell=$version;backendProductVersion=$binaryVersion;backendHash=$hash;setupHash=$setupHash;installMs=$elapsed;startupMs=$actual.elapsedMs;target=$target;reportedBackendState=$actual.probe.version})
    $priorHash=$hash;$priorSetupHash=$setupHash
  }
  $report=[ordered]@{status='passed-direct-NSIS-upgrades';versions=@($results.ToArray());logicalAccountingEqual=$true;settingsPreserved=$true;shortcutTargetPreserved=$true;limitations='Direct CI NSIS invocation, not signed in-app activation; state/backend display migration, rollback, functional UI, offline isolation, key rotation remain unproven.'}
  $report | ConvertTo-Json -Depth 8 | Set-Content -Encoding utf8 (Join-Path $evidence 'nsis-three-version-upgrades.json')
  $report | ConvertTo-Json -Depth 8 | Write-Host
}finally{
  Remove-Item Env:MANDI_CI_PROBE_FILE -ErrorAction SilentlyContinue
  # Only remove isolated scratch evidence after success/failure; leave the installed test app for runner disposal.
  if(Test-Path $work){Remove-Item -LiteralPath $work -Recurse -Force}
}
