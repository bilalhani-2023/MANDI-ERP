param([Parameter(Mandatory)][string]$Work)
$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne 'true'){throw 'CI only'}
$release=Test-Path -LiteralPath 'internal-release-request.json'
# The existing integrated build is not an isolated signer. Fail before reading any owner secrets.
if($release){throw 'SEC-06 BLOCKED: owner-key release requires a separately isolated signing stage; integrated builder may use test keys only'}
$pem=$env:MANDI_DEV_SIGNING_KEY
$pfx64=$env:MANDI_DEV_WINDOWS_PFX
$password=$env:MANDI_DEV_WINDOWS_PFX_PASSWORD
if($password){$password=$password.TrimEnd([char]13,[char]10)}
foreach($n in @('MANDI_DEV_SIGNING_KEY','MANDI_DEV_WINDOWS_PFX','MANDI_DEV_WINDOWS_PFX_PASSWORD')){Remove-Item "Env:$n" -ErrorAction SilentlyContinue}
$private=Join-Path $Work 'private.pem'
$publicCert=Join-Path $Work 'development-publisher.cer'
if($release){
 $req=Get-Content internal-release-request.json -Raw | ConvertFrom-Json
 if($req.purpose -ne 'internal-development-only' -or $req.updateKeySha256 -notmatch '^[a-fA-F0-9]{64}$' -or $req.certificateSha256 -notmatch '^[a-fA-F0-9]{64}$'){throw 'Invalid owner approval'}
 if(!$pem -or !$pfx64 -or !$password){throw 'Development signing secrets missing'}
 [IO.File]::WriteAllText($private,$pem,[Text.UTF8Encoding]::new($false))
 $pfx=Join-Path $Work 'private.pfx'
 [IO.File]::WriteAllBytes($pfx,[Convert]::FromBase64String($pfx64))
 try{
 $leaf=@(Import-PfxCertificate -FilePath $pfx -CertStoreLocation Cert:\CurrentUser\My -Password (ConvertTo-SecureString $password -AsPlainText -Force) | Where-Object {$_.HasPrivateKey})
 if($leaf.Count -ne 1){throw 'Expected one signing certificate'}
 $cert=$leaf[0]
 }finally{Remove-Item -LiteralPath $pfx -Force}
}else{
 node -e "const fs=require('fs'),c=require('crypto');const p=c.generateKeyPairSync('ed25519');fs.writeFileSync(process.argv[1],p.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx'});" $private
 if($LASTEXITCODE -ne 0){throw 'Test key generation failed'}
 $cert=New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=MANDI ERP Internal CI TEST ONLY' -CertStoreLocation Cert:\CurrentUser\My -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 -NotAfter (Get-Date).AddDays(7)
}
$pem=$null;$pfx64=$null;$password=$null
$sha=[Security.Cryptography.SHA256]::Create()
try{$certHash=[BitConverter]::ToString($sha.ComputeHash($cert.RawData)).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
$keyHash=node -e "const c=require('crypto'),fs=require('fs');const k=c.createPublicKey(c.createPrivateKey(fs.readFileSync(process.argv[1])));if(k.asymmetricKeyType!=='ed25519')throw Error('Wrong key');console.log(c.createHash('sha256').update(k.export({type:'spki',format:'der'})).digest('hex'));" $private
if($LASTEXITCODE -ne 0){throw 'Key verification failed'}
if($release -and ($certHash -ne $req.certificateSha256 -or $keyHash -ne $req.updateKeySha256)){throw 'Approved fingerprints differ'}
if($cert.Subject -ne $cert.Issuer -or $cert.NotAfter -le (Get-Date).AddDays(1) -or $cert.NotBefore -gt (Get-Date) -or $cert.Subject -notlike 'CN=MANDI ERP Internal*'){throw 'Invalid internal publisher'}
# Read the DER extension, not PowerShell's version-dependent extended property.
$extension=@($cert.Extensions | Where-Object {$_.Oid.Value -eq '2.5.29.37'})
if($extension.Count -ne 1){throw 'Exactly one EKU extension required'}
$decoded=[Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($extension[0],$extension[0].Critical)
$eku=@($decoded.EnhancedKeyUsages | ForEach-Object {$_.Value})
if($eku.Count -ne 1 -or $eku[0] -ne '1.3.6.1.5.5.7.3.3'){throw 'Code signing EKU only required'}
$basic=$cert.Extensions | Where-Object {$_.Oid.Value -eq '2.5.29.19'}
if($basic -and ([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]$basic).CertificateAuthority){throw 'CA certificates forbidden'}
Export-Certificate -Cert $cert -FilePath $publicCert | Out-Null
# Explicit trust in disposable runner ONLY.
Import-Certificate -FilePath $publicCert -CertStoreLocation Cert:\CurrentUser\Root | Out-Null
Import-Certificate -FilePath $publicCert -CertStoreLocation Cert:\CurrentUser\TrustedPublisher | Out-Null
@{release=$release;updateKeySha256=$keyHash;certificateSha256=$certHash;thumbprint=$cert.Thumbprint;subject=$cert.Subject} | ConvertTo-Json | Set-Content (Join-Path $Work 'trust.json') -Encoding utf8
