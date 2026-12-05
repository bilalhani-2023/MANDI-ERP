param([Parameter(Mandatory)][string]$Evidence,[Parameter(Mandatory)][string]$Candidate,[Parameter(Mandatory)][string]$Request)
$ErrorActionPreference='Stop'
# Always write a fail-closed report; final publication only after exact evidence is verified.
node scripts/security/release-gate.cjs $Candidate $Evidence $Request
if($LASTEXITCODE -ne 0){throw 'Mandatory security gates not all passed; delivery blocked'}
