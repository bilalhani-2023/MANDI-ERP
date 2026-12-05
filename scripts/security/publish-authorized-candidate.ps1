$ErrorActionPreference='Stop'
$r=Get-Content internal-review-request.json -Raw | ConvertFrom-Json
if($r.purpose -ne 'internal-review-publication-only' -or $r.zeroAdditionalSpend -ne $true -or $r.freeQuotaConfirmed -ne $true -or $r.run -notmatch '^\d+$' -or $r.commit -notmatch '^[a-f0-9]{40}$' -or $r.candidateSha256 -notmatch '^[a-f0-9]{64}$'){throw 'Invalid publication request'}
$age=[DateTime]::UtcNow-[DateTime]::Parse($r.budgetCheckedUtc).ToUniversalTime()
if($age.TotalHours -lt 0 -or $age.TotalHours -gt 24){throw 'Quota authorization stale'}
$vault=(Resolve-Path -LiteralPath $env:MANDI_LAB_VAULT).Path
$stage=Join-Path $vault "run-$($r.run)"
$origin=Get-Content (Join-Path $stage 'origin.json') -Raw | ConvertFrom-Json
if($origin.commit -ne $r.commit -or $origin.run -ne [string]$r.run -or $origin.repository -ne $env:GITHUB_REPOSITORY){throw 'Candidate provenance mismatch'}
$changes=@(git diff --name-only $r.commit $env:GITHUB_SHA)
if($LASTEXITCODE -ne 0 -or $changes.Count -ne 1 -or $changes[0] -ne 'internal-review-request.json'){throw 'Candidate source or policy changed; new acceptance required'}
$run=Invoke-RestMethod -Uri "https://api.github.com/repos/$env:GITHUB_REPOSITORY/actions/runs/$($r.run)" -Headers @{Authorization="Bearer $env:GH_TOKEN";Accept='application/vnd.github+json'}
if($run.status -ne 'completed' -or $run.head_sha -ne $r.commit -or $run.head_branch -ne 'p0/first-update-internal'){throw 'Original run is not the completed authorized branch candidate'}
$publicationRun=$env:GITHUB_RUN_ID;$publicationCommit=$env:GITHUB_SHA
$env:GITHUB_RUN_ID=[string]$r.run;$env:GITHUB_SHA=$r.commit
try{
 $candidate=Join-Path $stage 'candidate';$evidence=Join-Path $stage 'evidence'
 node scripts/security/release-gate.cjs $candidate $evidence (Join-Path $stage 'owner-request.json')
 if($LASTEXITCODE -ne 0){throw 'Mandatory gates still blocked'}
 $report=Get-Content (Join-Path $evidence 'SECURITY-REPORT.json') -Raw | ConvertFrom-Json
 if($report.decision -ne 'ALLOWED_INTERNAL_ONLY' -or $report.candidateSha256 -ne $r.candidateSha256){throw 'Owner approved a different candidate'}
 $out=Join-Path (Get-Location) 'authorized-internal-delivery'
 if(Test-Path $out){throw 'Unexpected publication folder'}
 Copy-Item -LiteralPath $candidate -Destination $out -Recurse
 node scripts/security/release-gate.cjs $out $evidence (Join-Path $stage 'owner-request.json')
 if($LASTEXITCODE -ne 0){Remove-Item -LiteralPath $out -Recurse -Force;throw 'Copied artifact gate failed'}
 Add-Content -LiteralPath $env:GITHUB_OUTPUT -Value 'allowed=true'
}finally{$env:GITHUB_RUN_ID=$publicationRun;$env:GITHUB_SHA=$publicationCommit}
