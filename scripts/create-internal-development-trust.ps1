# Owner's trusted Windows workstation only. Requires free Node.js.
$ErrorActionPreference='Stop'
$dir=Join-Path $env:LOCALAPPDATA 'MANDI ERP Development Trust'
if(Test-Path -LiteralPath $dir){throw 'Trust already exists; never overwrite or rotate automatically'}
if(!(Get-Command node -ErrorAction SilentlyContinue)){throw 'Install Node.js LTS from nodejs.org first'}
New-Item -ItemType Directory $dir | Out-Null
node -e "const fs=require('fs'),p=require('path'),c=require('crypto');const d=process.argv[1],k=c.generateKeyPairSync('ed25519');fs.writeFileSync(p.join(d,'dev-private.pem'),k.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx'});fs.writeFileSync(p.join(d,'dev-public.pem'),k.publicKey.export({type:'spki',format:'pem'}),{flag:'wx'});fs.writeFileSync(p.join(d,'update-key-sha256.txt'),c.createHash('sha256').update(k.publicKey.export({type:'spki',format:'der'})).digest('hex'),{flag:'wx'});" $dir
if($LASTEXITCODE -ne 0){throw 'Key generation failed'}
$cert=New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=MANDI ERP Internal Development' -CertStoreLocation Cert:\CurrentUser\My -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddYears(1)
$pw=Read-Host 'Choose a strong password for encrypted PFX' -AsSecureString
Export-PfxCertificate -Cert $cert -FilePath (Join-Path $dir 'dev-publisher.pfx') -Password $pw | Out-Null
Export-Certificate -Cert $cert -FilePath (Join-Path $dir 'dev-publisher.cer') | Out-Null
$sha=[Security.Cryptography.SHA256]::Create()
try{$fingerprint=[BitConverter]::ToString($sha.ComputeHash($cert.RawData)).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
@{updateKeySha256=(Get-Content (Join-Path $dir 'update-key-sha256.txt') -Raw).Trim();certificateSha256=$fingerprint} | ConvertTo-Json | Set-Content (Join-Path $dir 'public-fingerprints.json')
Get-Content (Join-Path $dir 'public-fingerprints.json')
Write-Host "Keys saved locally: $dir. Do not share private keys or passwords in chat. No trust enrolled."
