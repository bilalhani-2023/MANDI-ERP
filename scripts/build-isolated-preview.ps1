$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne 'true'){throw 'CI only'}
function Check($s){if($LASTEXITCODE -ne 0){throw $s}}
$work=Join-Path $env:RUNNER_TEMP 'mandi-preview'
New-Item -ItemType Directory $work | Out-Null
$desktop=(Resolve-Path Source/ManagerDesktop).Path
function Get-VerifiedArtifact($id,$digest,$kind){
 $zip=Join-Path $work "$kind.zip"
 curl.exe --fail --silent --show-error --location -H "Authorization: Bearer $env:GH_TOKEN" -H "Accept: application/vnd.github+json" -o $zip "https://api.github.com/repos/bilalhani-2023/MANDI-ERP/actions/artifacts/$id/zip"
 Check 'Artifact download failed'
 if((Get-FileHash $zip).Hash -ne $digest){throw 'Immutable archive hash mismatch'}
 $dir=Join-Path $work $kind
 Expand-Archive $zip $dir
 $sha=$env:GITHUB_SHA;$run=$env:GITHUB_RUN_ID
 try{
   $env:GITHUB_SHA='0898aefea9e7b2ff81244477525c25ac6cbf9b9d';$env:GITHUB_RUN_ID='47567181901'
   python scripts/first-update-build-manifest.py verify $kind $dir | Out-Host
   Check 'Immutable artifact verification failed'
 }finally{$env:GITHUB_SHA=$sha;$env:GITHUB_RUN_ID=$run}
 return $dir
}
$inv=Get-VerifiedArtifact 15952762435 '599754f62e498471f4c909bc6d58bef09fddbaa0d95cb5c4016198936df328dd' 'inv01'
$fixture=Get-VerifiedArtifact 15953150659 'e61960c564c448001730d5c2668af14c26e7a4c4119b4ae656b25794bcab015e' 'bootstrap'
Copy-Item (Join-Path $inv 'backend') (Join-Path $desktop 'ManagerServer') -Recurse
Copy-Item (Join-Path $fixture 'fixture') (Join-Path $desktop 'PreviewFixture') -Recurse
Push-Location $desktop
try{
 npm ci;Check 'Electron dependencies failed'
 npm version 0.6.11 --no-git-tag-version;Check 'Version failed'
 node -e "const f=require('fs'),p=require('./package.json');p.mandiPreview=true;p.build.appId='com.mandiyemen.erp.preview';p.build.extraResources.push({from:'PreviewFixture',to:'PreviewFixture'});f.writeFileSync('package.json',JSON.stringify(p,null,2));"
 Check 'Preview packaging configuration failed'
 python -c "from PIL import Image; Image.open('build/mandi-logo.png').convert('RGBA').resize((256,256),Image.Resampling.LANCZOS).save('build/mandi-icon.png')"
 Check 'Icon failed'
 node ../../scripts/stamp-build-identity.cjs;Check 'Version identity failed'
 npx --no-install electron-builder --win --x64 --dir --publish never --config.directories.output=dist-preview
 Check 'Portable Electron packaging failed'
}finally{Pop-Location}
$portable=Join-Path $desktop 'dist-preview/win-unpacked'
$target=Join-Path $portable 'MANDI ERP.exe'
if(!(Test-Path $target)){throw 'Missing portable executable'}
if((Get-FileHash (Join-Path $portable 'resources/ManagerServer/ManagerServer.exe')).Hash -ne (Get-FileHash (Join-Path $inv 'backend/ManagerServer.exe')).Hash){throw 'Packaged engine mismatch'}
$trial=Join-Path $env:LOCALAPPDATA 'MANDI ERP Preview'
$originalProfile=Join-Path $env:APPDATA 'MANDI ERP'
$originalData=Join-Path $env:LOCALAPPDATA 'MANDI ERP Data/Data'
if((Test-Path $trial) -or (Test-Path $originalProfile) -or (Test-Path $originalData)){throw 'Fresh disposable runner required'}
New-Item -ItemType Directory -Force $originalProfile,$originalData | Out-Null
Set-Content -LiteralPath (Join-Path $originalProfile 'config.json') -Value '{"dataPath":"C:\\DO-NOT-READ-PREVIEW"}'
Set-Content -LiteralPath (Join-Path $originalData 'ORIGINAL-DO-NOT-TOUCH.txt') -Value 'original accounting path canary'
function TreeHashes($d){@((Get-ChildItem $d -Recurse -File | Sort-Object FullName | ForEach-Object {"$($_.FullName)|$((Get-FileHash $_.FullName).Hash)"}))}
$before=@(@(TreeHashes $originalProfile)+@(TreeHashes $originalData))
$evidence=Join-Path (Get-Location) 'preview-evidence'
New-Item -ItemType Directory $evidence | Out-Null
$env:MANDI_CI_LIFECYCLE_FILE=Join-Path $evidence 'electron-lifecycle.jsonl'
$p=Start-Process -FilePath $target -PassThru
$ready=$false;$deadline=[DateTime]::UtcNow.AddSeconds(90)
while([DateTime]::UtcNow -lt $deadline){
 try{
   $p.Refresh();if($p.HasExited){throw 'Preview exited before readiness'}
   $events=@(Get-Content $env:MANDI_CI_LIFECYCLE_FILE | ForEach-Object {$_ | ConvertFrom-Json})
   $render=$events | Where-Object {$_.event -eq 'user-window-rendered' -and $_.pid -eq $p.Id} | Select-Object -Last 1
   if(!$render -or $p.MainWindowHandle -eq 0){throw 'Awaiting visible renderer'}
   $listener=@(Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 15986 -State Listen | Select-Object -ExpandProperty OwningProcess -Unique)
   if($listener.Count -ne 1 -or $listener[0] -ne $render.backendPid){throw 'Wrong live listener'}
   $child=Get-CimInstance Win32_Process -Filter ("ProcessId="+$listener[0])
   if($child.ParentProcessId -ne $p.Id -or $child.ExecutablePath -ne (Join-Path $portable 'resources\ManagerServer\ManagerServer.exe') -or !$child.CommandLine.Contains((Join-Path $trial 'Data'))){throw 'Backend is not isolated preview'}
   $http=Invoke-WebRequest -Uri 'http://127.0.0.1:15986/' -TimeoutSec 3
   if($http.StatusCode -ne 200 -or !$http.Content.Length){throw 'HTTP failed'}
   $ready=$true;break
 }catch{$last=$_.Exception.Message}
 Start-Sleep -Milliseconds 500
}
if(!$ready){throw "Preview failed: $last"}
python -c "from PIL import ImageGrab; import sys; ImageGrab.grab().save(sys.argv[1])" (Join-Path $evidence 'preview.png')
Check 'Screenshot failed'
[void]$p.CloseMainWindow()
if(!$p.WaitForExit(90000) -or $p.ExitCode -ne 0){throw 'Graceful preview close failed'}
$env:MANDI_CI_PROBE_FILE=Join-Path $evidence 'runtime.json'
$q=Start-Process -FilePath $target -ArgumentList '--mandi-ci-probe' -PassThru
if(!$q.WaitForExit(120000) -or $q.ExitCode -ne 0){throw 'Reopen failed'}
$r=Get-Content $env:MANDI_CI_PROBE_FILE -Raw | ConvertFrom-Json
if($r.version -ne '0.6.11' -or $r.buildIdentity.activeBackend -ne '0.6.11' -or $r.profile -ne (Join-Path $trial 'Profile') -or $r.dataPath -ne (Join-Path $trial 'Data') -or !$r.windowCreated){throw 'Preview runtime identity failed'}
$after=@(@(TreeHashes $originalProfile)+@(TreeHashes $originalData))
if(($before -join '|') -ne ($after -join '|')){throw 'Original paths changed'}
node Tests/mandi-installed-accounting.test.cjs (Join-Path $portable 'resources/ManagerServer') (Join-Path $trial 'Data') (Join-Path $evidence 'accounting.json')
Check 'Native fixture accounting failed'
$out=Join-Path (Get-Location) 'MANDI-ERP-0.6.11-Preview'
New-Item -ItemType Directory $out | Out-Null
Copy-Item "$portable\*" $out -Recurse
Copy-Item 'docs/PREVIEW-AR.txt' $out
@{version='0.6.11';sourceBackendArtifact=15952762435;sourceRun=47567181901;commit=$env:GITHUB_SHA;run=$env:GITHUB_RUN_ID;originalCanariesUnchanged=$true;rendered=$true;localPreview=$true;authenticode='NotSigned; stop if Windows blocks';updates='download replacement preview; no unsigned package import'} | ConvertTo-Json | Set-Content (Join-Path $out 'PREVIEW-STATUS.json')
Write-Host 'PASS portable preview; visible window, isolated data, reopen, native accounting, original path canaries unchanged'
