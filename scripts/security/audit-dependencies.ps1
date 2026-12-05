param([Parameter(Mandatory)][string]$Evidence)
$ErrorActionPreference='Stop'
# Public vulnerability metadata only; never send source, proprietary archives or accounting data.
$root=(Get-Location).Path
$bad=$false
Push-Location Source/ManagerDesktop
try{
 $output=& npm audit --json --audit-level=low
 $exit=$LASTEXITCODE
 $output | Set-Content -LiteralPath (Join-Path $Evidence 'npm-audit.json') -Encoding utf8
 try{$a=($output -join [Environment]::NewLine) | ConvertFrom-Json;if($exit -ne 0 -or !$a.metadata -or $a.metadata.vulnerabilities.total -ne 0 -or $a.error){$bad=$true}}catch{$bad=$true}
}finally{Pop-Location}
$projects=@(Get-ChildItem Source -Recurse -File -Filter '*.csproj' | Where-Object {$_.FullName -notmatch '[\\/](bin|obj|node_modules)[\\/]'} | Sort-Object FullName)
if(!$projects.Count){throw 'No .NET projects'}
$index=0
foreach($p in $projects){
 $index++
 $restore=& dotnet restore $p.FullName -p:NuGetAudit=true -p:NuGetAuditMode=all '-p:NuGetAuditLevel=low' '-p:WarningsAsErrors=NU1900%3BNU1901%3BNU1902%3BNU1903%3BNU1904%3BNU1905' 2>&1
 $exit=$LASTEXITCODE
 # Keep only status and warning codes, not arbitrary error output or possible credentials.
 @{project=[IO.Path]::GetRelativePath($root,$p.FullName);exit=$exit;warnings=@([regex]::Matches(($restore -join ' '),'NU190[0-5]') | ForEach-Object {$_.Value} | Sort-Object -Unique)} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $Evidence "nuget-restore-$index.json")
 if($exit -ne 0){$bad=$true;continue}
 $out=& dotnet list $p.FullName package --include-transitive --vulnerable --format json --no-restore
 $exit=$LASTEXITCODE
 $out | Set-Content -LiteralPath (Join-Path $Evidence "nuget-audit-$index.json") -Encoding utf8
 try{
  $j=($out -join [Environment]::NewLine) | ConvertFrom-Json
  if($exit -ne 0 -or !$j.projects -or $j.problems){$bad=$true;continue}
  foreach($proj in $j.projects){foreach($f in $proj.frameworks){foreach($pkg in @($f.topLevelPackages)+@($f.transitivePackages)){if($pkg -and $pkg.vulnerabilities){$bad=$true}}}}
 }catch{$bad=$true}
}
@{projects=$projects.Count;completedUtc=(Get-Date).ToUniversalTime().ToString('o');npmAndNugetReportedClean=(!$bad);limitations='Runtime, Electron/Chromium bundled components and exact resolved build graph need independent coverage review.'} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $Evidence 'dependency-audit-summary.json')
if($bad){throw 'SEC-02 BLOCKED: known vulnerabilities or audit error'}
