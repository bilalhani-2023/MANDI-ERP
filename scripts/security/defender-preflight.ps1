$ErrorActionPreference='Stop'
# Read-only check. Do not enroll certificates, change Defender or enable sample uploads.
$s=Get-MpComputerStatus
$p=Get-MpPreference
if(!$s.AntivirusEnabled -or !$s.RealTimeProtectionEnabled -or !$s.AMServiceEnabled){throw 'SEC-01 BLOCKED: Defender must be enabled'}
if([int]$p.SubmitSamplesConsent -ne 2){throw 'PRIVACY BLOCKED: sample submission policy is not NeverSend; use approved isolated Windows lab'}
if(@($p.ExclusionPath | Where-Object {$_}).Count -or @($p.ExclusionProcess | Where-Object {$_}).Count -or @($p.ExclusionExtension | Where-Object {$_}).Count){throw 'SEC-01 BLOCKED: exclusions need independent review'}
Update-MpSignature
$s=Get-MpComputerStatus
if(!$s.AntivirusEnabled -or !$s.RealTimeProtectionEnabled -or !$s.AntivirusSignatureVersion -or $s.AntivirusSignatureAge -gt 1){throw 'SEC-01 BLOCKED: definitions not current'}
Write-Host "Defender preflight OK; signature $($s.AntivirusSignatureVersion); no sample submission. Not a scan result."
