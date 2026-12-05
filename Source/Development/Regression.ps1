$ErrorActionPreference = 'Stop'
try {
    $source = Split-Path -Parent $PSScriptRoot
    $root = Split-Path -Parent $source
    if (!(Test-Path -LiteralPath (Join-Path $root '.mandi-workspace'))) { throw 'Workspace marker missing.' }
    $logs = Join-Path $root 'Logs'
    New-Item -ItemType Directory -Force -Path $logs | Out-Null
    $log = Join-Path $logs ('regression-' + (Get-Date -Format yyyyMMdd-HHmmss) + '.log')
    Get-Command dotnet.exe -ErrorAction Stop | Out-Null
    $env:MANDI_DEV_MODE = '0'
    $ErrorActionPreference = 'Continue'
    & dotnet.exe run --project (Join-Path $source 'MandiTests\ProductionRegistry\ProductionRegistry.csproj') --configuration Release 2>&1 | Tee-Object -FilePath $log
    $rc = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($rc -ne 0) { throw "Registry regression failed: $log" }
    $ErrorActionPreference = 'Continue'
    & dotnet.exe run --project (Join-Path $source 'MandiTests\ItemMetadata\ItemMetadata.csproj') --configuration Release 2>&1 | Tee-Object -FilePath $log -Append
    $rc = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($rc -ne 0) { throw "Item metadata regression failed: $log" }
    $ErrorActionPreference = 'Continue'
    & dotnet.exe run --project (Join-Path $source 'MandiTests\LinePackaging\LinePackaging.csproj') --configuration Release 2>&1 | Tee-Object -FilePath $log -Append
    $rc = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($rc -ne 0) { throw "Line packaging regression failed: $log" }
    $ErrorActionPreference = 'Continue'
    & dotnet.exe run --project (Join-Path $source 'MandiTests\ItemGallery\ItemGallery.csproj') --configuration Release 2>&1 | Tee-Object -FilePath $log -Append
    $rc = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($rc -ne 0) { throw "Item gallery regression failed: $log" }
    $ErrorActionPreference = 'Continue'
    & dotnet.exe run --project (Join-Path $source 'MandiTests\InventoryCommitments\InventoryCommitments.csproj') --configuration Release 2>&1 | Tee-Object -FilePath $log -Append
    $rc = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($rc -ne 0) { throw "Inventory commitment regression failed: $log" }
    $ErrorActionPreference = 'Continue'
    & dotnet.exe run --project (Join-Path $source 'MandiTests\InventoryPersistence\InventoryPersistence.csproj') --configuration Release 2>&1 | Tee-Object -FilePath $log -Append
    $rc = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($rc -ne 0) { throw "Inventory persistence regression failed: $log" }
    if (Get-Command node.exe -ErrorAction SilentlyContinue) {
        foreach ($test in @('line-warning.test.cjs','preventive-stock.test.cjs','v066.test.cjs','item-image.test.cjs','packaging-line.test.cjs')) {
            $ErrorActionPreference = 'Continue'
            & node.exe (Join-Path $source ('MandiTests\' + $test)) 2>&1 | Tee-Object -FilePath $log -Append
            $rc = $LASTEXITCODE
            $ErrorActionPreference = 'Stop'
            if ($rc -ne 0) { throw "JavaScript regression failed: $test" }
        }
    } else { Write-Host 'JavaScript tests NOT RUN: Node.js not installed.' -ForegroundColor Yellow }
    Write-Host "Executed tests completed; see $log. Full accounting and browser integration remain separate acceptance gates." -ForegroundColor Green
    exit 0
} catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
