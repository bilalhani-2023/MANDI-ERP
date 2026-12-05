param([ValidateSet('Verify','Launch')][string]$Mode='Verify')
$ErrorActionPreference='Stop'
$source=[IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$base=Join-Path $env:LOCALAPPDATA 'MandiCore01B'
$latest=Join-Path $base 'latest-session.txt'
$manifest=Join-Path $source 'CORE01B-SOURCE-MANIFEST.json'
$session=$null; $lock=$null; $locked=$false; $report=$null
function Assert-PlainPath([string]$path) {
    $p=[IO.Path]::GetFullPath($path)
    while ($p) {
        if (Test-Path -LiteralPath $p) {
            if ((Get-Item -LiteralPath $p -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw "Reparse point refused: $p"}
        }
        $parent=[IO.Path]::GetDirectoryName($p)
        if (!$parent -or $parent -eq $p) {break}; $p=$parent
    }
}
function Under([string]$child,[string]$parent) {
    $p=[IO.Path]::GetFullPath($parent).TrimEnd('\')+'\'
    return [IO.Path]::GetFullPath($child).StartsWith($p,[StringComparison]::OrdinalIgnoreCase)
}
function Hash([string]$path) {return (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()}
function CheckedPath([string]$root,[string]$relative) {
    if (!$relative -or [IO.Path]::IsPathRooted($relative) -or $relative -match '(^|[/\\])\.\.?($|[/\\])|:') {throw "Invalid manifest path: $relative"}
    $p=[IO.Path]::GetFullPath((Join-Path $root $relative))
    if (!(Under $p $root)) {throw "Path outside workspace: $relative"}
    return $p
}
function Save-Report {
    $report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $session 'verification.json') -Encoding UTF8
}
function Step([string]$name,[string]$exe,[string[]]$arguments) {
    $file=Join-Path $session ('Logs\'+$name+'.log')
    Write-Host "=== $name ===" -ForegroundColor Cyan
    Add-Content -LiteralPath $log -Value "`r`n=== $name ==="
    '' | Set-Content -LiteralPath $file -Encoding UTF8
    $timer=[Diagnostics.Stopwatch]::StartNew()
    $old=$ErrorActionPreference; $ErrorActionPreference='Continue'; $rc=1
    try { & $exe @arguments 2>&1 | Tee-Object -FilePath $file | Out-Host; $rc=$LASTEXITCODE }
    finally { $ErrorActionPreference=$old; $timer.Stop() }
    if (Test-Path -LiteralPath $file) {Get-Content -LiteralPath $file | Add-Content -LiteralPath $log}
    $s=[ordered]@{name=$name;exit_code=$rc;seconds=$timer.Elapsed.TotalSeconds;log=$file;state=if($rc -eq 0){'passed'}else{'failed'};failure_excerpt=if($rc -ne 0){@(Get-Content -LiteralPath $file -Tail 20)}else{@()}}
    $report.steps+=@($s); Save-Report
    return $s
}
function Record-Suite($suite,$step,[string]$blocked) {
    $labels=@(); $reason=$blocked
    if ($null -ne $step) {
        $labels=@(Get-Content -LiteralPath $step.log | Where-Object {$_ -cmatch '^PASS '} | ForEach-Object {$_.Substring(5)})
        if ($step.exit_code -ne 0) {$reason="Exit $($step.exit_code); see $($step.log)"}
    }
    $expected=@($suite.expected_cases)
    $cases=@(); $missing=@(); $extra=@(); $index=0
    if ($expected.Count -gt 0) {
        foreach ($label in $expected) {
            $index++
            $needed=@($expected | Where-Object {$_ -ceq $label}).Count
            $count=@($labels | Where-Object {$_ -ceq $label}).Count
            if ($count -eq $needed) {$cases+=@([ordered]@{id=$index;name=$label;state='passed'})}
            else {$missing+=@($label); $cases+=@([ordered]@{id=$index;name=$label;state='not_confirmed';reason=if($reason){$reason}else{'Expected PASS marker absent or duplicated'}})}
        }
        $extra=@($labels | Where-Object {$expected -cnotcontains $_})
    } else {
        foreach ($label in $labels) {$cases+=@([ordered]@{name=$label;state='passed'})}
    }
    $status='blocked'
    if ($null -ne $step) {
        $status=if($step.exit_code -eq 0 -and $missing.Count -eq 0 -and $extra.Count -eq 0 -and $labels.Count -gt 0 -and ($expected.Count -eq 0 -or $labels.Count -eq $expected.Count)){'passed'}else{'failed'}
        if($status -eq 'failed' -and !$reason){$reason='Unexpected or absent PASS markers; review suite log'}
    }
    $report.suites+=@([ordered]@{name=$suite.name;kind=$suite.kind;state=$status;expected_count=if($expected.Count){$expected.Count}else{$null};observed_pass_markers=$labels.Count;cases=$cases;unexpected_labels=$extra;reason=$reason;failure_excerpt=if($step){$step.failure_excerpt}else{$null};log=if($step){$step.log}else{$null}})
    Save-Report
}
function Check-Artifacts($r,[string]$dir) {
    if(!$r.artifacts -or @($r.artifacts).Count -eq 0){throw 'Build hashes missing.'}
    foreach($entry in $r.artifacts){
        $p=CheckedPath $dir $entry.path; Assert-PlainPath $p
        if(!(Test-Path -LiteralPath $p -PathType Leaf) -or (Hash $p) -cne $entry.sha256){throw "Build file changed: $($entry.path)"}
    }
    $actual=@(Get-ChildItem -LiteralPath $dir -Recurse -Force -File)
    if($actual.Count -ne @($r.artifacts).Count){throw 'Unexpected build files. Verify again.'}
}
function Server-Smoke([string]$dotnet,[string]$dll) {
    $dir=Join-Path $session 'SmokeData'; New-Item -ItemType Directory -Path $dir | Out-Null
    Assert-PlainPath $dir
    $out=Join-Path $session 'Logs\smoke-stdout.log'; $err=Join-Path $session 'Logs\smoke-stderr.log'
    $timer=[Diagnostics.Stopwatch]::StartNew(); $proc=$null; $url=$null; $status=$null
    try {
        $proc=Start-Process -FilePath $dotnet -ArgumentList @( ('"'+$dll+'"'), '--path', ('"'+$dir+'"'), '--urls', 'http://127.0.0.1:0') -WorkingDirectory (Split-Path -Parent $dll) -PassThru -RedirectStandardOutput $out -RedirectStandardError $err -NoNewWindow
        while ($timer.Elapsed.TotalSeconds -lt 120) {
            $proc.Refresh(); if($proc.HasExited){throw "Server exited: $($proc.ExitCode). See $err"}
            if(Test-Path -LiteralPath $out){
                $content=Get-Content -LiteralPath $out -Raw -ErrorAction SilentlyContinue
                if($content -match 'Now listening on:\s+(http://127\.0\.0\.1:[0-9]+)'){$url=$Matches[1]; break}
            }
            Start-Sleep -Milliseconds 250
        }
        if(!$url){throw 'No loopback listener reported within 120 seconds.'}
        $request=[Net.HttpWebRequest]::Create($url+'/'); $request.Proxy=$null; $request.Timeout=15000; $request.AllowAutoRedirect=$false
        $response=$request.GetResponse()
        try {$status=[int]$response.StatusCode; if($status -lt 200 -or $status -ge 400){throw "Unexpected HTTP status $status"}} finally {$response.Close()}
        $proc.Refresh()
        $report.smoke=[ordered]@{state='passed';url=$url;http_status=$status;startup_and_http_seconds=$timer.Elapsed.TotalSeconds;working_set_bytes=$proc.WorkingSet64;stdout=$out;stderr=$err;scope='Fresh isolated data, root HTTP only; no interactive or financial acceptance'}
    } catch {$report.smoke=[ordered]@{state='failed';reason=$_.Exception.Message;stdout=$out;stderr=$err}}
    finally {if($proc){$proc.Refresh();if(!$proc.HasExited){Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue; $null=$proc.WaitForExit(10000)}; $proc.Dispose()};$timer.Stop()}
    Save-Report
}
try {
    $active=Join-Path $env:USERPROFILE 'MandiDev'
    if($source -ieq $active -or (Under $source $active) -or (Under $active $source)){throw 'Extract to a separate folder outside MandiDev.'}
    Assert-PlainPath $source; Assert-PlainPath $base
    if(!(Test-Path -LiteralPath $manifest -PathType Leaf)){throw 'Source manifest missing. Extract the complete CORE01B ZIP.'}
    $manifestHash=Hash $manifest
    $m=Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json
    if($m.format -ne 'CORE01B-source-v1' -or !$m.files){throw 'Invalid source manifest.'}
    New-Item -ItemType Directory -Force -Path $base | Out-Null
    $lock=[Threading.Mutex]::new($false,'Local\MANDI-CORE01B-Verification')
    try{$locked=$lock.WaitOne(0)}catch [Threading.AbandonedMutexException]{$locked=$true}
    if(!$locked){throw 'Another CORE01B verifier or trial is active.'}
    $env:MANDI_DEV_MODE='0'; $env:ASPNETCORE_ENVIRONMENT='Production'; $env:DOTNET_ENVIRONMENT='Production'
    if($Mode -eq 'Launch') {
        if(!(Test-Path -LiteralPath $latest -PathType Leaf)){throw 'Run VERIFY-CORE01.cmd first.'}
        Assert-PlainPath $latest
        $session=(Get-Content -LiteralPath $latest -Raw).Trim()
        if(!(Under $session $base)){throw 'Invalid verification session path.'}; Assert-PlainPath $session
        $resultPath=Join-Path $session 'verification.json'; Assert-PlainPath $resultPath
        $r=Get-Content -LiteralPath $resultPath -Raw | ConvertFrom-Json
        if(!$r.trial_eligible -or $r.source_manifest_sha256 -cne $manifestHash){throw 'Latest verification did not authorize this isolated trial. No server started.'}
        $dir=Join-Path $session 'Source\ManagerServer\bin\Release\net10.0'; Assert-PlainPath $dir
        Check-Artifacts $r $dir
        $data=Join-Path $session 'TrialData'; Assert-PlainPath $data
        $marker=Join-Path $data '.mandi-core01b-trial'
        if(!(Test-Path -LiteralPath $data)) {New-Item -ItemType Directory -Path $data | Out-Null; $manifestHash | Set-Content -LiteralPath $marker -Encoding ASCII}
        Assert-PlainPath $marker
        if(!(Test-Path -LiteralPath $marker -PathType Leaf) -or (Get-Content -LiteralPath $marker -Raw).Trim() -cne $manifestHash){throw 'Trial data marker missing or invalid. Refusing to start.'}
        if(Get-NetTCPConnection -LocalPort 15996 -State Listen -ErrorAction SilentlyContinue){throw 'Port 15996 occupied. No server started.'}
        $dotnet=(Get-Command dotnet.exe -ErrorAction Stop).Source
        Write-Host 'Isolated trial only. Do not import live company data. Open http://127.0.0.1:15996 after Now listening.' -ForegroundColor Yellow
        Write-Host "Trial data: $data"
        Push-Location $dir
        try {& $dotnet (Join-Path $dir 'ManagerServer.dll') --path $data --urls 'http://127.0.0.1:15996'; exit $LASTEXITCODE} finally {Pop-Location}
    }
    $sessions=Join-Path $base 'Sessions'; Assert-PlainPath $sessions; New-Item -ItemType Directory -Force -Path $sessions | Out-Null
    $session=Join-Path $sessions ((Get-Date -Format yyyyMMdd-HHmmss)+'-'+[guid]::NewGuid().ToString('N').Substring(0,8))
    New-Item -ItemType Directory -Path $session | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $session 'Logs') | Out-Null
    Assert-PlainPath $latest; $session | Set-Content -LiteralPath $latest -Encoding UTF8
    $log=Join-Path $session 'verification.log'; 'CORE01B verification (no operational release)' | Set-Content -LiteralPath $log -Encoding UTF8
    $report=[ordered]@{format='CORE01B-verification-v1';source_revision=$m.source_revision;source_manifest_sha256=$manifestHash;started_utc=[DateTime]::UtcNow.ToString('o');session=$session;environment=[ordered]@{os=[Environment]::OSVersion.VersionString;logical_processors=[Environment]::ProcessorCount;is_64bit_os=[Environment]::Is64BitOperatingSystem;powerShell=$PSVersionTable.PSVersion.ToString()};source_integrity='not_checked';steps=@();suites=@();smoke=@{state='not_run'};artifacts=@();trial_eligible=$false;release_eligible=$false;state='running';remaining_gates=@('Warehouse allocations','Cross-process concurrency and idempotent retry','Interactive browser flows and permissions','Full financial reconciliation and backup recovery','1k/10k/100k movement performance')}
    Save-Report
    Write-Host "Evidence: $session" -ForegroundColor Cyan
    $copy=Join-Path $session 'Source'; New-Item -ItemType Directory -Path $copy | Out-Null
    $seen=@{}
    foreach($entry in $m.files){
        $from=CheckedPath $source $entry.path; $to=CheckedPath $copy $entry.path
        if($seen.ContainsKey($entry.path)){throw "Duplicate manifest entry: $($entry.path)"};$seen[$entry.path]=$true
        Assert-PlainPath $from
        if(!(Test-Path -LiteralPath $from -PathType Leaf) -or (Hash $from) -cne $entry.sha256){throw "Source verification failed: $($entry.path)"}
        $parent=Split-Path -Parent $to; if(!(Test-Path -LiteralPath $parent)){New-Item -ItemType Directory -Force -Path $parent | Out-Null}
        Copy-Item -LiteralPath $from -Destination $to
        if((Hash $to) -cne $entry.sha256){throw "Source copy verification failed: $($entry.path)"}
    }
    $report.source_integrity='passed'; Save-Report
    $plan=Get-Content -LiteralPath (Join-Path $copy 'Development\Core01B-test-plan.json') -Raw | ConvertFrom-Json
    $project=Join-Path $copy 'ManagerServer\ManagerServer.csproj'
    [xml]$projectXml=Get-Content -LiteralPath $project -Raw
    $target=@($projectXml.Project.PropertyGroup | ForEach-Object {$_.TargetFramework} | Where-Object {$_})[0]
    $language=@($projectXml.Project.PropertyGroup | ForEach-Object {$_.LangVersion} | Where-Object {$_})[0]
    $report.project=[ordered]@{target_framework=$target;language=$language;global_json=(Test-Path -LiteralPath (Join-Path $copy 'global.json'))}
    if($target -ne 'net10.0' -or $language -ne '13'){throw 'Project requirements differ from the expected CORE01A source.'}
    $temp=Join-Path $session 'Temp'; New-Item -ItemType Directory -Path $temp | Out-Null; $env:TEMP=$temp; $env:TMP=$temp
    Push-Location $copy
    try {
        $node=Get-Command node.exe -ErrorAction SilentlyContinue
        if($node){$null=Step 'node-version' $node.Source @('--version')}else{Write-Host 'Node.js missing: https://nodejs.org/en/download' -ForegroundColor Yellow}
        foreach($suite in @($plan.suites | Where-Object {$_.kind -eq 'javascript'})){
            if($node){$s=Step $suite.name $node.Source @((Join-Path $copy $suite.path));Record-Suite $suite $s ''}else{Record-Suite $suite $null 'Node.js missing'}
        }
        $dotnet=Get-Command dotnet.exe -ErrorAction SilentlyContinue; $build=$null; $block=''
        if(!$dotnet){$block='.NET 10 SDK missing: https://dotnet.microsoft.com/download/dotnet/10.0';Write-Host $block -ForegroundColor Yellow}
        else {
            $info=Step 'dotnet-info' $dotnet.Source @('--info'); $ver=Step 'dotnet-version' $dotnet.Source @('--version')
            $sdk=(Get-Content -LiteralPath $ver.log -Raw).Trim();$report.environment.sdk=$sdk
            if($info.exit_code -ne 0 -or $ver.exit_code -ne 0 -or $sdk -notmatch '^10\.0\.\d+([-.].*)?$'){$block="A selected .NET 10 SDK is required; found $sdk. https://dotnet.microsoft.com/download/dotnet/10.0"}
            else {
                $restore=Step 'manager-restore' $dotnet.Source @('restore',$project)
                if($restore.exit_code -ne 0){$block='ManagerServer restore failed. See manager-restore.log; check https://api.nuget.org/v3/index.json and configured NuGet sources.'}
                else {$build=Step 'manager-build' $dotnet.Source @('build',$project,'-c','Release','--no-restore',('-bl:'+(Join-Path $session 'Logs\manager-build.binlog')));if($build.exit_code -ne 0){$block='ManagerServer build failed. See manager-build.log.'}}
            }
        }
        if($block){Write-Host $block -ForegroundColor Red}
        foreach($suite in @($plan.suites | Where-Object {$_.kind -eq 'csharp'})){
            if($block){Record-Suite $suite $null $block; continue}
            $testProject=Join-Path $copy $suite.path
            $testBuild=Step ($suite.name+'-build') $dotnet.Source @('build',$testProject,'-c','Release',('-bl:'+(Join-Path $session ('Logs\'+$suite.name+'-build.binlog'))))
            if($testBuild.exit_code -ne 0){Record-Suite $suite $null "Test build failed: $($testBuild.log)";continue}
            $s=Step ($suite.name+'-run') $dotnet.Source @('run','--project',$testProject,'-c','Release','--no-build','--no-restore');Record-Suite $suite $s ''
        }
        if(!$block){
            $dir=Join-Path $copy 'ManagerServer\bin\Release\net10.0'; $dll=Join-Path $dir 'ManagerServer.dll'
            if(!(Test-Path -LiteralPath $dll -PathType Leaf)){throw 'Build reported success but ManagerServer.dll is missing.'}
            Server-Smoke $dotnet.Source $dll
            $report.artifacts=@(Get-ChildItem -LiteralPath $dir -Recurse -Force -File | ForEach-Object {Assert-PlainPath $_.FullName; [ordered]@{path=$_.FullName.Substring($dir.Length+1).Replace('\','/');sha256=(Hash $_.FullName)}})
        }
    } finally {Pop-Location}
    $report.trial_eligible=(!$block -and @($report.suites).Count -eq @($plan.suites).Count -and @($report.suites | Where-Object {$_.state -ne 'passed'}).Count -eq 0 -and $report.smoke.state -eq 'passed')
    $report.state=if($report.trial_eligible){'isolated_trial_checks_passed'}else{'blocked_or_failed'}
    $report.completed_utc=[DateTime]::UtcNow.ToString('o');Save-Report
    Write-Host "Result: $($report.state). No production release approval. Evidence: $session" -ForegroundColor $(if($report.trial_eligible){'Green'}else{'Red'})
    if($report.trial_eligible){Write-Host 'Use START-CORE01-TEST.cmd for an isolated manual trial (15996).' -ForegroundColor Cyan;exit 0}else{exit 1}
} catch {
    if($report){$report.state='blocked_or_failed';$report.trial_eligible=$false;$report.failure=$_.Exception.Message;Save-Report}
    Write-Host $_.Exception.Message -ForegroundColor Red
    if($session){Write-Host "Evidence: $session"};exit 1
} finally {if($locked){$lock.ReleaseMutex()};if($lock){$lock.Dispose()}}
