# Synthetic local development only. PowerShell 7+, Git and .NET 10 SDK.
[CmdletBinding()]
param([switch]$SmokeTest,[switch]$ReuseBuild)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Run-Native { param([string]$Program,[string[]]$Arguments)
    & $Program @Arguments
    if($LASTEXITCODE -ne 0){throw "$Program failed ($LASTEXITCODE)"}
}
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Push-Location $root
$old=@{}
$server=$null
try {
    if($env:CODESPACES -eq 'true'){throw 'Use the existing private preview supervisor in Codespaces.'}
    if($PSVersionTable.PSVersion.Major -lt 7){throw 'PowerShell 7 or newer required'}
    Get-Command git,dotnet -ErrorAction Stop | Out-Null
    $sdks=& dotnet --list-sdks
    if($LASTEXITCODE -ne 0 -or !($sdks -match '^10\.')){throw '.NET 10 SDK required'}
    $origin=& git remote get-url origin
    if($LASTEXITCODE -ne 0 -or $origin -notmatch '(^|[:/])bilalhani-2023/MANDI-ERP(\.git)?$'){throw 'Unexpected Git origin'}
    $sha=(& git rev-parse HEAD).Trim()
    if($LASTEXITCODE -ne 0 -or $sha -notmatch '^[a-f0-9]{40}$'){throw 'No Git commit identity'}
    if((& git status --porcelain --untracked-files=normal)){throw 'Commit tracked source changes on your assigned feature branch before starting; never stage data.'}
    $data=Join-Path $root 'Data/LocalDevelopment'
    $marker=Join-Path $data '.mandi-development'
    foreach($dir in @((Join-Path $root 'Data'),$data)){
        if(Test-Path -LiteralPath $dir){if((Get-Item -LiteralPath $dir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Linked data directories forbidden'}}
    }
    if((& git ls-files -- Data/LocalDevelopment)){throw 'Tracked development data forbidden'}
    if($SmokeTest -and (Test-Path -LiteralPath $data)){throw 'Smoke test requires fresh isolated data; never deletes existing data'}
    if(Test-Path -LiteralPath $data){
        if(!(Test-Path -LiteralPath $marker) -or (Get-Content -LiteralPath $marker -Raw).Trim() -ne 'synthetic-local-only'){throw 'Unknown data directory; never import accounting data here'}
        if(Get-ChildItem -LiteralPath $data -Recurse -Force -Attributes ReparsePoint){throw 'Linked data entries forbidden'}
    }
    $listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,15994)
    try {$listener.Start()} finally {$listener.Stop()}
    foreach($key in @('MANDI_CI_NETWORK','MANDI_CI_NETWORK_PASSWORD','MANDI_CI_FIXTURE_EXPORT','MANDI_PREVIEW_CATALOG','MANDI_CI_ALL_TABS','MANDI_DEV_MODE','MANDI_DEV_LOCAL','MANDI_DEV_ROOT','MANDI_RUNNING_COMMIT','DOTNET_CLI_TELEMETRY_OPTOUT','GITHUB_SHA')){
        $old[$key]=[Environment]::GetEnvironmentVariable($key,'Process')
    }
    $env:DOTNET_CLI_TELEMETRY_OPTOUT='1'
    $dll=Join-Path $root 'Source/ManagerServer/bin/Debug/net10.0/ManagerServer.dll'
    $testProject='Source/MandiTests/InventoryPersistence/InventoryPersistence.csproj'
    if(!(Test-Path -LiteralPath $data)){
        if($SmokeTest){$secret=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))}
        else {
            $secret=(Read-Host 'Choose synthetic administrator password (at least 16 characters)' -AsSecureString)
            $secret=[Net.NetworkCredential]::new('',$secret).Password
            if($secret.Length -lt 16){throw 'Password too short'}
        }
        $parent=Split-Path $data
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
        $stage=Join-Path $parent ('.local-stage-'+[Guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $stage | Out-Null
        $env:MANDI_CI_NETWORK='1'; $env:MANDI_CI_NETWORK_PASSWORD=$secret
        $env:MANDI_CI_FIXTURE_EXPORT=$stage; $env:MANDI_PREVIEW_CATALOG='1'; $env:MANDI_CI_ALL_TABS='1'
        $env:GITHUB_SHA=$sha
        $argsList=@('run','--project',$testProject,'-c','Debug',"-p:MandiBuildCommit=$sha")
        if($ReuseBuild){$argsList+= '--no-build'}
        Run-Native 'dotnet' $argsList
        if(!(Test-Path -LiteralPath (Join-Path $stage 'Businesses/MANDI-DEMO-100.manager'))){throw 'Synthetic fixture missing'}
        Set-Content -LiteralPath (Join-Path $stage '.mandi-development') -Value 'synthetic-local-only' -Encoding utf8
        [IO.Directory]::Move($stage,$data)
        Remove-Item Env:MANDI_CI_NETWORK_PASSWORD,Env:MANDI_CI_FIXTURE_EXPORT,Env:MANDI_CI_NETWORK -ErrorAction SilentlyContinue
    } elseif(!$ReuseBuild) {
        Run-Native 'dotnet' @('build','Source/ManagerServer/ManagerServer.csproj','-c','Debug',"-p:MandiBuildCommit=$sha")
    }
    if(!(Test-Path -LiteralPath $dll)){throw 'Server build missing'}
    $env:MANDI_DEV_MODE='1';$env:MANDI_DEV_LOCAL='1';$env:MANDI_DEV_ROOT=$root;$env:MANDI_RUNNING_COMMIT=$sha
    $url='http://127.0.0.1:15994'
    $si=[Diagnostics.ProcessStartInfo]::new()
    $si.FileName=(Get-Command dotnet).Source
    $si.UseShellExecute=$false
    foreach($arg in @($dll,'--urls',$url,'--path',$data)){$si.ArgumentList.Add($arg)}
    if(!$SmokeTest){
        Write-Host "MANDI ERP local development: $url (commit $sha). Ctrl+C to stop."
        Run-Native 'dotnet' @($dll,'--urls',$url,'--path',$data)
    } else {
        $server=[Diagnostics.Process]::Start($si)
        $handler=[Net.Http.HttpClientHandler]::new()
        $handler.AllowAutoRedirect=$false
        $handler.UseProxy=$false
        $client=[Net.Http.HttpClient]::new($handler)
        $client.Timeout=[TimeSpan]::FromSeconds(3)
        try {
            $ready=$false
            $observed='no HTTP response'
            for($i=0;$i -lt 30;$i++){
                if($server.HasExited){throw 'Local server exited before readiness'}
                try {
                    $response=$client.GetAsync("$url/").GetAwaiter().GetResult()
                    try {
                        $code=[int]$response.StatusCode
                        $identity=if($response.Headers.Contains('X-Mandi-Running-Commit')){($response.Headers.GetValues('X-Mandi-Running-Commit') -join '')}else{''}
                        $observed="HTTP $code; exact identity matched=$($identity -eq $sha)"
                        if($code -ge 200 -and $code -lt 400 -and $identity -ceq $sha){$ready=$true;break}
                    } finally {$response.Dispose()}
                } catch [Net.Http.HttpRequestException] {} catch [Threading.Tasks.TaskCanceledException] {}
                Start-Sleep -Seconds 1
            }
            if(!$ready){throw "Local running commit not verified: $observed"}
            # Native Basic authorization on an explicitly local endpoint, no automatic credential forwarding.
            $client.DefaultRequestHeaders.Authorization=[Net.Http.Headers.AuthenticationHeaderValue]::new('Basic',[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("administrator:"+$secret)))
            $target=[Uri]::new("$url/")
            $authorized=$false
            for($hop=0;$hop -lt 5;$hop++){
                $companyResponse=$client.GetAsync($target).GetAwaiter().GetResult()
                try {
                    if([int]$companyResponse.StatusCode -eq 200){
                        $html=$companyResponse.Content.ReadAsStringAsync().GetAwaiter().GetResult()
                        $authorized=$html.Contains('MANDI-DEMO-100')
                        break
                    }
                    if([int]$companyResponse.StatusCode -lt 300 -or [int]$companyResponse.StatusCode -ge 400 -or $null -eq $companyResponse.Headers.Location){break}
                    $target=[Uri]::new($target,$companyResponse.Headers.Location)
                    if($target.Scheme -ne 'http' -or $target.Host -ne '127.0.0.1' -or $target.Port -ne 15994){throw 'Unexpected authentication redirect'}
                } finally {$companyResponse.Dispose()}
            }
            if(!$authorized){throw 'Native authenticated synthetic company not found'}
        } finally {$client.Dispose()}
        Write-Host "PASS PM-008 actual independent local server startup, authenticated synthetic company and exact running SHA $sha"
        # CI only disposable local data; no live data or credentials are published.
    }
} finally {
    if($null -ne $server){
        if(!$server.HasExited){$server.Kill($true);if(!$server.WaitForExit(10000)){throw 'Synthetic smoke server did not exit'}}
        $server.Dispose()
    }
    foreach($key in $old.Keys){[Environment]::SetEnvironmentVariable($key,$old[$key],'Process')}
    Pop-Location
}
