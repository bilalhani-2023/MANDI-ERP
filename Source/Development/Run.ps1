param([ValidateSet('Development','Testing','Watch')][string]$Mode = 'Development', [ValidateSet('Run','Build','Benchmark')][string]$Action = 'Run')
$ErrorActionPreference = 'Stop'
$mutex = $null
$locked = $false
try {
    $source = Split-Path -Parent $PSScriptRoot
    $root = Split-Path -Parent $source
    if (!(Test-Path -LiteralPath (Join-Path $root '.mandi-workspace'))) { throw 'Workspace marker missing. Run the original setup first.' }
    $mutex = [System.Threading.Mutex]::new($false, 'Local\MANDI-DEV-V4-Workspace')
    try { $locked = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) { throw 'Another MANDI workspace runner or update is active. Save documents and close it first.' }
    $dev = $Mode -ne 'Testing'
    $name = if ($dev) {'Development'} else {'Testing'}
    $port = if ($dev) {15994} else {15995}
    $config = if ($dev) {'Debug'} else {'Release'}
    $data = Join-Path $root ('Data\' + $name)
    $marker = Join-Path $data ('.mandi-' + $name.ToLowerInvariant())
    if (!(Test-Path -LiteralPath $marker -PathType Leaf) -or !(Test-Path -LiteralPath (Join-Path $data 'Businesses') -PathType Container)) { throw 'Isolated data directory missing. Refusing to use default Manager data.' }
    foreach ($dir in @($root,(Join-Path $root 'Data'),$data)) {
        if ((Get-Item -LiteralPath $dir).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Linked data directory refused.'}
    }
    $listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($listener) { throw "Port $port is already occupied. Close the existing runner before starting again." }
    Get-Command dotnet.exe -ErrorAction Stop | Out-Null
    $project = Join-Path $source 'ManagerServer\ManagerServer.csproj'
    $env:MANDI_DEV_MODE = if ($dev) {'1'} else {'0'}
    $env:MANDI_DEV_ROOT = $root
    $env:MANDI_DEV_COMMIT = 'unknown (Git unavailable)'
    $env:MANDI_DEV_BUILD = 'not built'
    $env:DOTNET_WATCH_SUPPRESS_BROWSER_REFRESH = '1'
    $env:DOTNET_WATCH_RESTART_ON_RUDE_EDIT = '0'
    $env:ASPNETCORE_ENVIRONMENT = if ($dev) {'Development'} else {'Production'}
    if (Get-Command git.exe -ErrorAction SilentlyContinue) {
        $commit = & git.exe -C $source rev-parse HEAD
        if ($LASTEXITCODE -ne 0) {throw 'Cannot read Git checkpoint.'}
        $dirty = @(& git.exe -C $source status --porcelain)
        if ($LASTEXITCODE -ne 0) {throw 'Cannot inspect Git status.'}
        $env:MANDI_DEV_COMMIT = if ($dirty.Count) {"$commit (uncommitted changes)"} else {$commit}
        if ($Mode -ne 'Watch' -and $dirty.Count) {throw 'Commit local source changes before cached build/run. No data changed.'}
    } else {throw 'Git is required for reproducible builds.'}
    if ($Mode -eq 'Watch') {
        if ($Action -ne 'Run') {throw 'Watch supports Run only.'}
        Write-Host 'Experimental dotnet watch: source changes can restart the server. Save or close all documents before editing any source. No automatic browser refresh.' -ForegroundColor Yellow
        if ((Read-Host 'Type WATCH to continue') -cne 'WATCH') {exit 1}
    }
    $logs = Join-Path $root 'Logs'
    New-Item -ItemType Directory -Force -Path $logs | Out-Null
    $sdk = (& dotnet.exe --version | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or !$sdk) {throw 'Cannot identify .NET SDK.'}
    if ($sdk -notmatch '^10\.') {throw "Expected .NET 10 SDK, found $sdk"}
    $cache = Join-Path $root ('BuildCache\' + $config)
    New-Item -ItemType Directory -Force -Path $cache | Out-Null
    $key = $commit + '-' + ($sdk -replace '[^a-zA-Z0-9.-]','_')
    $snapshot = Join-Path $cache $key
    $stamp = Join-Path $snapshot 'mandi-build.json'
    $bin = Join-Path $source ('ManagerServer\bin\' + $config + '\net10.0')
    function Test-Snapshot {
        if (!(Test-Path -LiteralPath $stamp -PathType Leaf)) {return $false}
        try {
            $m = Get-Content -LiteralPath $stamp -Raw | ConvertFrom-Json
            if ($m.commit -ne $commit -or $m.sdk -ne $sdk -or $m.config -ne $config) {return $false}
            foreach ($file in @('ManagerServer.dll','ManagerServer.deps.json','ManagerServer.runtimeconfig.json')) {
                $f = Join-Path $snapshot $file
                if (!(Test-Path -LiteralPath $f -PathType Leaf) -or (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash -ne $m.hashes.$file) {return $false}
            }
            return $true
        } catch {return $false}
    }
    function Invoke-Build([string]$label, [bool]$noRestore) {
        $tag = $name + '-' + $label + '-' + (Get-Date -Format yyyyMMdd-HHmmss-fff)
        $buildLog = Join-Path $logs ($tag + '.log')
        $binLog = Join-Path $logs ($tag + '.binlog')
        $buildArgs = @('build',$project,'-c',$config,"-bl:$binLog")
        if ($noRestore) {$buildArgs += '--no-restore'}
        Write-Host "Building $name ($config), $label; no clean or publish." -ForegroundColor Cyan
        $timer = [Diagnostics.Stopwatch]::StartNew()
        $ErrorActionPreference = 'Continue'
        try { & dotnet.exe @buildArgs 2>&1 | Tee-Object -FilePath $buildLog | Out-Host; $rc = $LASTEXITCODE }
        finally {$ErrorActionPreference = 'Stop'}
        $timer.Stop()
        $record = [pscustomobject]@{utc=(Get-Date).ToUniversalTime().ToString('o');commit=$commit;sdk=$sdk;config=$config;operation=$label;seconds=$timer.Elapsed.TotalSeconds;exitCode=$rc;log=$buildLog;binlog=$binLog}
        $record | Export-Csv -LiteralPath (Join-Path $logs 'build-metrics.csv') -Append -NoTypeInformation -Encoding UTF8
        if ($rc -ne 0) {throw "Build failed; log: $buildLog"}
        Write-Host ('Build succeeded in {0:N2} s | {1}' -f $record.seconds,$buildLog) -ForegroundColor Green
        return $record
    }
    Push-Location $source
    try {
        $url = "http://127.0.0.1:$port"
        if ($Mode -eq 'Watch') {
            $env:MANDI_DEV_BUILD = 'Experimental watch; build status is in console'
            & dotnet.exe watch --project $project run --configuration Debug --no-launch-profile -- --path $data --urls $url
            exit $LASTEXITCODE
        }
        $valid = Test-Snapshot
        if (!$valid -or $Action -ne 'Run') {
            $record = Invoke-Build 'normal-incremental' $false
            if ($Action -eq 'Benchmark') {
                foreach ($i in 1..3) { $null = Invoke-Build "warm-no-restore-$i" $true }
            }
            $hashes = @{}
            foreach ($file in @('ManagerServer.dll','ManagerServer.deps.json','ManagerServer.runtimeconfig.json')) {
                $hashes[$file] = (Get-FileHash -LiteralPath (Join-Path $bin $file) -Algorithm SHA256).Hash
            }
            if (!(Test-Snapshot)) {
                if (Test-Path -LiteralPath $snapshot) {throw 'Existing build snapshot is invalid; no overwrite. Keep it for diagnosis.'}
                $stage = Join-Path $cache ('stage-' + [guid]::NewGuid().ToString('N'))
                New-Item -ItemType Directory -Path $stage | Out-Null
                foreach ($entry in (Get-ChildItem -LiteralPath $bin -Force)) { Copy-Item -LiteralPath $entry.FullName -Destination $stage -Recurse }
                foreach ($file in $hashes.Keys) {
                    if ((Get-FileHash -LiteralPath (Join-Path $stage $file) -Algorithm SHA256).Hash -ne $hashes[$file]) {throw 'Build snapshot integrity check failed.'}
                }
                @{commit=$commit;sdk=$sdk;config=$config;hashes=$hashes;builtUtc=$record.utc;seconds=$record.seconds} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $stage 'mandi-build.json') -Encoding UTF8
                Move-Item -LiteralPath $stage -Destination $snapshot
            }
            if (!(Test-Snapshot)) {throw 'No verified build snapshot available.'}
        }
        if ($Action -ne 'Run') {
            Write-Host "Build evidence: $logs\build-metrics.csv" -ForegroundColor Green
            exit 0
        }
        $m = Get-Content -LiteralPath $stamp -Raw | ConvertFrom-Json
        $env:MANDI_DEV_BUILD = if ($valid) {"Reused verified build; no build/restore this run ($($m.builtUtc))"} else {"New build succeeded ($($m.builtUtc))"}
        Write-Host $env:MANDI_DEV_BUILD -ForegroundColor Green
        Write-Host "Open $url after the server says Now listening. Data: $data" -ForegroundColor Cyan
        Write-Host 'Press Ctrl+C only after saving/closing documents to stop the server.'
        # The snapshot is separate from incremental bin/obj; failed builds cannot overwrite it.
        Push-Location $snapshot
        try { & dotnet.exe (Join-Path $snapshot 'ManagerServer.dll') --path $data --urls $url; exit $LASTEXITCODE }
        finally {Pop-Location}
    } finally { Pop-Location }
} catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
finally {if ($locked) {$mutex.ReleaseMutex()}; if ($mutex) {$mutex.Dispose()}}
