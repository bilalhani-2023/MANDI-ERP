param(
 [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$CertificateSha256,
 [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$InstallerSha256,
 [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$PackageSha256
)
$ErrorActionPreference='Stop'
# Read-only preflight. Compare independently reviewed hashes from the authenticated private CI run.
$folder=$PSScriptRoot
$certificate=Join-Path $folder 'MANDI-Internal-Publisher.cer'
$installer=Join-Path $folder 'MANDI-ERP-Internal-0.6.10-Setup.exe'
$package=Join-Path $folder 'INV-01-0.6.11.mandiupdate'
foreach($pair in @(@($certificate,$CertificateSha256),@($installer,$InstallerSha256),@($package,$PackageSha256))){
 if((Get-FileHash -LiteralPath $pair[0] -Algorithm SHA256).Hash -ne $pair[1]){throw 'Delivery fingerprint mismatch'}
}
$root=Join-Path $env:ProgramFiles 'MANDI ERP'
foreach($pair in @(
 @((Join-Path $root 'MANDI ERP.exe'),'2BB99C491420ACEA5FED20891452F6259C5EBEC81EF366CC3D2CDEC66F06FC07'),
 @((Join-Path $root 'resources\app.asar'),'2F2D45C356B39FE00B16BAB91BAE076FA17407C778719B64D4B37E0B5B9987CD'),
 @((Join-Path $root 'resources\ManagerServer\ManagerServer.exe'),'88B77DAB715E329BA82A3C53E9C50AD311AA07FC35A06129427A41F7B0253BDC')
)){if((Get-FileHash -LiteralPath $pair[0] -Algorithm SHA256).Hash -ne $pair[1]){throw 'Historical installation differs; stop'}}
$cert=[System.Security.Cryptography.X509Certificates.X509Certificate2]::new($certificate)
if($cert.Subject -ne 'CN=MANDI ERP Internal Development' -or $cert.NotAfter -le (Get-Date)){throw 'Unexpected or expired internal publisher'}
$sig=Get-AuthenticodeSignature -LiteralPath $installer
if(!$sig.SignerCertificate -or $sig.SignerCertificate.Thumbprint -ne $cert.Thumbprint){throw 'Installer signer differs from approved certificate'}
if($sig.Status -ne 'Valid'){throw "Windows trust not established ($($sig.Status)); do not execute or bypass warnings"}
if(Get-Process -Name 'MANDI ERP','ManagerServer' -ErrorAction SilentlyContinue){throw 'Close all ERP/ManagerServer processes gracefully before installing'}
Write-Host 'PASS exact original installation, delivery SHA256, Windows signature and stopped processes. No files changed.'
