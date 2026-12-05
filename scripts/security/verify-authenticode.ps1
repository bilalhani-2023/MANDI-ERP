param([Parameter(Mandatory)][string[]]$Roots,[Parameter(Mandatory)][string]$Evidence,[Parameter(Mandatory)][string]$PublisherCertificateSha256)
$ErrorActionPreference='Stop'
$inventory=@()
foreach($root in $Roots){
 $dir=(Resolve-Path -LiteralPath $root).Path
 foreach($f in (Get-ChildItem -LiteralPath $dir -Recurse -File | Where-Object {$_.Extension -in '.exe','.dll','.sys','.ocx','.node','.msi','.ps1'})){
  $s=Get-AuthenticodeSignature -LiteralPath $f.FullName
  $fingerprint=$null
  if($s.SignerCertificate){$h=[Security.Cryptography.SHA256]::Create();try{$fingerprint=[BitConverter]::ToString($h.ComputeHash($s.SignerCertificate.RawData)).Replace('-','').ToLowerInvariant()}finally{$h.Dispose()}}
  $inventory+=@{root=$dir;file=[IO.Path]::GetRelativePath($dir,$f.FullName);sha256=(Get-FileHash -LiteralPath $f.FullName).Hash.ToLowerInvariant();status=[string]$s.Status;publisher=$s.SignerCertificate.Subject;certificateSha256=$fingerprint;internalPublisher=($fingerprint -eq $PublisherCertificateSha256)}
 }
}
@{files=$inventory;completedUtc=(Get-Date).ToUniversalTime().ToString('o')} | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $Evidence 'authenticode-raw.json')
if(!$inventory.Count -or @($inventory | Where-Object {$_.status -ne 'Valid' -or !$_.certificateSha256}).Count){throw 'SEC-08 BLOCKED: unsigned/untrusted executable or native library; exact legacy bytes cannot be silently exempted'}
Write-Host 'Authenticode inventory valid; publisher allowlist and signed package verification still required.'
