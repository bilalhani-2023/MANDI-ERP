param(
 [Parameter(Mandatory)][string]$Installer,
 [Parameter(Mandatory)][ValidatePattern('^[A-Fa-f0-9]{64}$')][string]$ExpectedPublisherCertificateSha256
)
$ErrorActionPreference='Stop'
# Independent verification; does not execute the installer, access accounting data, or enroll trust.
$file=(Resolve-Path -LiteralPath $Installer).Path
$sig=Get-AuthenticodeSignature -LiteralPath $file
if($sig.Status -ne 'Valid' -or !$sig.SignerCertificate -or !$sig.TimeStamperCertificate){throw 'Valid timestamped Windows Authenticode signature required'}
$sha=[System.Security.Cryptography.SHA256]::Create()
try{$actual=[BitConverter]::ToString($sha.ComputeHash($sig.SignerCertificate.RawData)).Replace('-','')}
finally{$sha.Dispose()}
if($actual -ne $ExpectedPublisherCertificateSha256){throw 'Publisher certificate differs from independently approved identity'}
[ordered]@{status='signature-verified-not-release-approval';installerSha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash;publisher=$sig.SignerCertificate.Subject;certificateSha256=$actual;timestampSigner=$sig.TimeStamperCertificate.Subject} | ConvertTo-Json
