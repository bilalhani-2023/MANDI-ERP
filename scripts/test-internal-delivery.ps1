$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne 'true'){throw 'CI only'}
$signerPem=$env:MANDI_INTERNAL_SIGNING_KEY
$expectedFingerprint=$env:MANDI_INTERNAL_PUBLIC_KEY_SHA256
Remove-Item Env:MANDI_INTERNAL_SIGNING_KEY -ErrorAction SilentlyContinue
$internal=[bool]($signerPem -and $expectedFingerprint)
if([bool]$signerPem -ne [bool]$expectedFingerprint){throw 'Configure both internal signing secret and public fingerprint'}
if($internal -and $expectedFingerprint -notmatch '^[a-fA-F0-9]{64}$'){throw 'Invalid owner-approved development fingerprint'}
$work=Join-Path $env:RUNNER_TEMP 'first-update'
New-Item -ItemType Directory $work | Out-Null
$evidence=Join-Path (Get-Location) 'first-update-evidence'
New-Item -ItemType Directory $evidence | Out-Null
$desktop=(Resolve-Path Source/ManagerDesktop).Path
$backend=Join-Path $desktop 'ManagerServer'
$profile=Join-Path $env:APPDATA 'MANDI ERP'
$data=Join-Path $env:LOCALAPPDATA 'MANDI ERP Data\Data'
$root=Join-Path $env:ProgramFiles 'MANDI ERP'
$target=Join-Path $root 'MANDI ERP.exe'
if((Test-Path $profile) -or (Test-Path $data) -or (Test-Path $root)){throw 'Fresh runner required'}
function Check($message){if($LASTEXITCODE -ne 0){throw $message}}
function Setup($file,$update){
 $a=@('/S','/allusers');if($update){$a+='--updated'}
 $proc=Start-Process -FilePath $file -ArgumentList $a -PassThru
 if(!$proc.WaitForExit(300000) -or $proc.ExitCode -ne 0){throw 'NSIS installation failed'}
}
function Links {
 $wsh=New-Object -ComObject WScript.Shell
 $links=@((Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'MANDI ERP.lnk'),(Join-Path ([Environment]::GetFolderPath('CommonPrograms')) 'MANDI ERP.lnk'))
 foreach($link in $links){if(!(Test-Path $link) -or $wsh.CreateShortcut($link).TargetPath -ne $target){throw "Shortcut mismatch: $link"}}
}
function Probe($tag){
 $env:MANDI_CI_PROBE_FILE=Join-Path $work "$tag.json"
 $p=Start-Process -FilePath $target -ArgumentList '--mandi-ci-probe' -PassThru
 if(!$p.WaitForExit(180000) -or $p.ExitCode -ne 0 -or !(Test-Path $env:MANDI_CI_PROBE_FILE)){throw "Probe failed: $tag"}
 $r=Get-Content $env:MANDI_CI_PROBE_FILE -Raw | ConvertFrom-Json
 if(!$r.windowCreated -or $r.port -ne 15986 -or $r.dataPath -ne $data -or $r.profile -ne $profile){throw 'Runtime identity mismatch'}
 Remove-Item Env:MANDI_CI_PROBE_FILE
 return $r
}
$zip=Join-Path $work 'original.zip'
curl.exe --fail --silent --show-error --location -H "Authorization: Bearer $env:GH_TOKEN" -H "Accept: application/vnd.github+json" -o $zip 'https://api.github.com/repos/bilalhani-2023/MANDI-ERP/actions/artifacts/15947111532/zip'
Check 'Historical download failed'
if((Get-FileHash $zip).Hash -ne '01a2f8f08e816cf23ff9e5e88edfcd1a2ea9e62b9698e32eff306749f1687d2f'){throw 'Archive mismatch'}
Expand-Archive $zip (Join-Path $work 'original')
$setup=@(Get-ChildItem (Join-Path $work 'original') -Recurse -File -Filter 'MANDI-ERP-Setup.exe')
if($setup.Count -ne 1 -or (Get-FileHash $setup[0].FullName).Hash -ne '208B3269B9E6E4B8EEB5147664194B9747EBCB207D43C98FFE9CD9195701C7F4'){throw 'Original installer mismatch'}
Setup $setup[0].FullName $false
Links
foreach($x in @(
 @($target,'2BB99C491420ACEA5FED20891452F6259C5EBEC81EF366CC3D2CDEC66F06FC07'),
 @((Join-Path $root 'resources\app.asar'),'2F2D45C356B39FE00B16BAB91BAE076FA17407C778719B64D4B37E0B5B9987CD'),
 @((Join-Path $root 'resources\ManagerServer\ManagerServer.exe'),'88B77DAB715E329BA82A3C53E9C50AD311AA07FC35A06129427A41F7B0253BDC')
)){if((Get-FileHash $x[0]).Hash -ne $x[1]){throw 'Original installed file mismatch'}}
$legacy=Join-Path $work 'legacy'
Copy-Item (Join-Path $root 'resources\ManagerServer') $legacy -Recurse
$initial=Probe 'legacy'
if($initial.version -ne '0.6.9'){throw 'Original version mismatch'}
dotnet publish Source/ManagerServer/ManagerServer.csproj -c Release -r win-x64 --self-contained true /p:PublishSingleFile=true /p:Version=0.6.10 -o $backend
Check 'Bootstrap backend publish failed'
$env:MANDI_CI_FIXTURE_EXPORT=Join-Path $work 'accounting-fixture'
$fixtureProject=@(Get-ChildItem Source/MandiTests/InventoryPersistence -Filter '*.csproj')
if($fixtureProject.Count -ne 1){throw 'Fixture project missing'}
dotnet run --project $fixtureProject[0].FullName -c Release
Check 'Native accounting fixture failed'
Remove-Item Env:MANDI_CI_FIXTURE_EXPORT
$businesses=Join-Path $data 'Businesses'
if((Test-Path $businesses) -and @(Get-ChildItem $businesses -Force).Count -ne 0){throw 'Unexpected business data'}
New-Item -ItemType Directory -Force $businesses | Out-Null
Copy-Item (Join-Path $work 'accounting-fixture/Businesses/*') $businesses
$config=Join-Path $profile 'config.json'
@{dataPath=$data;mandiCiSetting='first-update-preserve'} | ConvertTo-Json | Set-Content -Encoding utf8 $config
$settingsHash=(Get-FileHash $config).Hash
node Tests/mandi-installed-accounting.test.cjs $legacy $data (Join-Path $work 'baseline.json')
Check 'Baseline accounting failed'
Push-Location $desktop
try{
 npm ci;Check 'npm ci failed'
 npm version 0.6.10 --no-git-tag-version;Check 'Version failed'
 python -c "from PIL import Image; Image.open('build/mandi-logo.png').convert('RGBA').resize((256,256),Image.Resampling.LANCZOS).save('build/mandi-icon.png')"
 Check 'Icon failed'
 node ../../scripts/stamp-build-identity.cjs;Check 'Identity failed'
 if($internal){[IO.File]::WriteAllText((Join-Path $work 'private.pem'),$signerPem.Trim()+[Environment]::NewLine,[Text.UTF8Encoding]::new($false))}
 else {node -e "const c=require('crypto'),f=require('fs');f.writeFileSync(process.argv[1],c.generateKeyPairSync('ed25519').privateKey.export({format:'pem',type:'pkcs8'}),{flag:'wx'})" (Join-Path $work 'private.pem');Check 'Test signer generation failed'}
 $signerPem=$null
 $prep=@($work,$legacy);if($internal){$prep+=$expectedFingerprint}
 node ../../scripts/prepare-internal-bootstrap.cjs @prep;Check 'Bootstrap signing failed'
 npm run dist -- "--config.directories.output=dist-first-bootstrap";Check 'Bootstrap installer build failed'
}finally{Pop-Location}
$bootstrap=(Resolve-Path (Join-Path $desktop 'dist-first-bootstrap/MANDI-ERP-Setup.exe')).Path
# A separate, short-lived non-exportable Windows leaf signer for this internal bootstrap only.
# The developer explicitly enrolls its PUBLIC certificate after authenticated fingerprint review.
$cert=New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=MANDI ERP Internal Development' -CertStoreLocation Cert:\CurrentUser\My -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 -KeyExportPolicy NonExportable -NotAfter (Get-Date).AddYears(1)
$certFile=Join-Path $work 'MANDI-Internal-Publisher.cer'
Export-Certificate -Cert $cert -FilePath $certFile | Out-Null
Import-Certificate -FilePath $certFile -CertStoreLocation Cert:\CurrentUser\Root | Out-Null
Import-Certificate -FilePath $certFile -CertStoreLocation Cert:\CurrentUser\TrustedPublisher | Out-Null
$sig=Set-AuthenticodeSignature -FilePath $bootstrap -Certificate $cert -HashAlgorithm SHA256
if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Thumbprint -ne $cert.Thumbprint){throw 'Internal Authenticode signing failed'}
$certHash=(Get-FileHash $certFile -Algorithm SHA256).Hash
$installerHash=(Get-FileHash $bootstrap -Algorithm SHA256).Hash
Write-Host "Internal publisher certificate SHA256: $certHash"
Write-Host "Internal signed installer SHA256: $installerHash"
$inv='050f031660664f166320598606468c39f276990b'
$paths=@('Source/ManagerServer/HttpHandlers/Businesses/Business/InventoryItems/InventoryItems.cs','Source/ManagerServer/wwwroot/resources/custom/mandi-catalog-v068.css','Source/ManagerServer/wwwroot/resources/custom/mandi-catalog-v068.js')
git checkout $inv -- @paths
Check 'Accepted INV-01 files unavailable'
foreach($file in $paths){if((git rev-parse "$($inv):$file") -ne (git hash-object $file)){throw "INV-01 source mismatch: $file"}}
$projects=@(Get-ChildItem Source/MandiTests -Recurse -Filter '*.csproj')
if($projects.Count -ne 6){throw 'Expected six regression projects'}
foreach($project in $projects){dotnet run --project $project.FullName -c Release;Check "Regression failed: $($project.Name)"}
$js=@(Get-ChildItem Source/MandiTests -Filter '*.test.cjs')
if($js.Count -ne 5){throw 'Expected five JS regression suites'}
foreach($test in $js){node $test.FullName;Check "Regression failed: $($test.Name)"}
python -m unittest discover -s Tests -p 'test_*.py' -v
Check 'Source regressions failed'
$candidate=Join-Path $work 'inv01-backend'
dotnet publish Source/ManagerServer/ManagerServer.csproj -c Release -r win-x64 --self-contained true /p:PublishSingleFile=true /p:Version=0.6.11 -o $candidate
Check 'INV-01 publish failed'
$key=Join-Path $work 'private.pem'
$package=Join-Path $work 'inv01.mandiupdate'
node scripts/make-mandiupdate.cjs $candidate 0.6.10 0.6.11 $key $package
Check 'Signed package failed'
node Tests/first-update-native-recovery.test.cjs $backend $candidate $data $package $key (Join-Path $evidence 'native-recovery.json')
Check 'Native interruption and recovery acceptance failed'
$packageHash=(Get-FileHash $package -Algorithm SHA256).Hash
Write-Host "Internal signed INV-01 package SHA256: $packageHash"
try {
 Setup $bootstrap $true
 Links
 $env:MANDI_CI_LIFECYCLE_FILE=Join-Path $evidence 'electron-lifecycle.jsonl'
 python Tests/first-update-local-ui.py $target $profile $evidence $package
 Check 'Actual Update Center delivery failed'
 $journal=Get-Content (Join-Path $profile 'Updates/state.json') -Raw | ConvertFrom-Json
 if($journal.version -ne '0.6.11' -or $journal.slot -ne '0.6.11' -or $journal.pending){throw 'Final version not committed'}
 # Verify actual restart, visible rendered window and ownership of the live accounting listener.
 $windows=@()
 $deadline=[DateTime]::UtcNow.AddSeconds(90)
 $active=Join-Path $profile 'Updates/versions/0.6.11'
 $expectedBackend=Join-Path $active 'ManagerServer.exe'
 $expectedHash=(Get-FileHash (Join-Path $candidate 'ManagerServer.exe')).Hash
 $ready=$false
 $lastReason='No readiness evidence yet'
 while([DateTime]::UtcNow -lt $deadline){
   try {
     $events=@(Get-Content $env:MANDI_CI_LIFECYCLE_FILE | ForEach-Object {$_ | ConvertFrom-Json})
     $restart=$events | Where-Object {$_.event -eq 'relaunch-requested'} | Select-Object -Last 1
     $committed=$events | Where-Object {$_.event -eq 'activation-committed' -and $_.version -eq '0.6.11'} | Select-Object -Last 1
     if(!$restart -or !$committed -or $restart.pid -eq $committed.pid){throw 'No distinct restarted Electron process'}
     if(Get-Process -Id $restart.pid -ErrorAction SilentlyContinue){throw 'Old Electron main process still running'}
     $render=$events | Where-Object {$_.event -eq 'user-window-rendered' -and $_.pid -eq $committed.pid} | Select-Object -Last 1
     if(!$render){throw 'No visible rendered application page in restarted process'}
     $windows=@(Get-Process -Id $committed.pid -ErrorAction Stop | Where-Object {$_.Path -eq $target -and $_.MainWindowHandle -ne 0})
     if(!$windows.Count){throw 'Restarted installed process has no main window'}
     $listeners=@(Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 15986 -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
     if($listeners.Count -ne 1 -or $listeners[0] -ne $render.backendPid){throw 'Unexpected HTTP listener identity'}
     $backendProcess=Get-CimInstance Win32_Process -Filter ("ProcessId="+$listeners[0])
     if(!$backendProcess -or $backendProcess.ParentProcessId -ne $committed.pid -or $backendProcess.ExecutablePath -ne $expectedBackend){throw 'Listener is not the restarted application child in signed slot'}
     if((Get-FileHash $backendProcess.ExecutablePath).Hash -ne $expectedHash){throw 'Running backend hash mismatch'}
     $http=Invoke-WebRequest -Uri 'http://127.0.0.1:15986/' -TimeoutSec 3
     if($http.StatusCode -ne 200 -or !$http.Content.Length){throw 'HTTP not ready'}
     $ready=$true;break
   }catch{$lastReason=$_.Exception.Message}
   Start-Sleep -Milliseconds 500
 }
 if(!$ready){throw "Activated application not ready: $lastReason"}
 @{version=$journal.version;previousPid=$restart.pid;restartedPid=$committed.pid;backendPid=$render.backendPid;backendPath=$backendProcess.ExecutablePath;backendSha256=$expectedHash;windowHandles=@($windows | ForEach-Object {$_.MainWindowHandle.ToInt64()});httpStatus=$http.StatusCode;path=$target;rendered=$true;restartAt=$restart.at;commitAt=$committed.at;renderAt=$render.at} | ConvertTo-Json | Set-Content (Join-Path $evidence 'activated-window-readiness.json')
 python -c "from PIL import ImageGrab; import sys; ImageGrab.grab().save(sys.argv[1])" (Join-Path $evidence 'activated-window.png')
 Check 'Activated window screenshot failed'
 foreach($p in $windows){[void]$p.CloseMainWindow()}
 foreach($p in $windows){if(!$p.WaitForExit(90000)){throw 'Graceful exit failed'}}
 $final=Probe 'after-local'
 if($final.version -ne '0.6.11' -or $final.shellVersion -ne '0.6.10' -or $final.buildIdentity.activeBackend -ne '0.6.11'){throw 'Final runtime version mismatch'}
 $active=Join-Path $profile 'Updates/versions/0.6.11'
 if((Get-FileHash (Join-Path $active 'ManagerServer.exe')).Hash -ne (Get-FileHash (Join-Path $candidate 'ManagerServer.exe')).Hash){throw 'Activated candidate mismatch'}
 node Tests/mandi-installed-accounting.test.cjs $active $data (Join-Path $work 'after.json') (Join-Path $work 'baseline.json')
 Check 'Final accounting comparison failed'
 Links
 if((Get-FileHash $config).Hash -ne $settingsHash){throw 'Settings changed'}
 @{status='passed-internal-local-delivery';shell='0.6.10';backend='0.6.11';originalArtifact=15947111532;invCommit=$inv;actualLocalImport=$true;nativeApproval=$true;accountingEqual=$true;settingsPreserved=$true;shortcutsPreserved=$true;installationPath=$root;limitations='Internal certificate, not public trust. Interrupted NSIS and physical power-loss recovery separate.'} | ConvertTo-Json | Set-Content (Join-Path $evidence 'acceptance.json')
 if($internal){
   # Never expose an ephemeral test key build. Only the exact signed/accepted bytes.
   $delivery=Join-Path (Get-Location) 'internal-delivery'
   New-Item -ItemType Directory $delivery | Out-Null
   Copy-Item $bootstrap (Join-Path $delivery 'MANDI-ERP-Internal-0.6.10-Setup.exe')
   Copy-Item $package (Join-Path $delivery 'INV-01-0.6.11.mandiupdate')
   Copy-Item $certFile $delivery
   Copy-Item (Join-Path $desktop 'mandi-update-public.pem') (Join-Path $delivery 'MANDI-Internal-Update-Public.pem')
   Copy-Item (Join-Path $evidence 'acceptance.json') $delivery
   Copy-Item scripts/verify-internal-bootstrap.ps1 $delivery
   @{mode='internal-development-only';run=$env:GITHUB_RUN_ID;commit=$env:GITHUB_SHA;certificateSha256=$certHash;installerSha256=$installerHash;packageSha256=$packageHash;developmentKeySha256=$expectedFingerprint;limitations='Not public-trust code signing; interrupted NSIS/power-loss recovery not yet proven; test only with backed-up isolated accounting data.'} | ConvertTo-Json | Set-Content (Join-Path $delivery 'release-identity.json')
   Write-Host 'PASS exact internal signed installer and local update acceptance; owner approval required before installation.'
 }else{Write-Host 'PASS fixture mode only; no customer installer/package uploaded.'}
}finally{
 Remove-Item Env:MANDI_CI_LIFECYCLE_FILE -ErrorAction SilentlyContinue
 Remove-Item (Join-Path $work 'private.pem') -Force -ErrorAction SilentlyContinue
}
