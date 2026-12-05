# MANDI ERP: quarantine retained unsigned backend artifacts. No execution, extraction, signing or upload.
param([Parameter(Mandatory)][string]$BootstrapZip,[Parameter(Mandatory)][string]$Inv01Zip)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
if(!$env:MANDI_LAB_VAULT){throw 'Use the approved isolated Windows lab, never the accounting workstation.'}
$vault=(Resolve-Path -LiteralPath $env:MANDI_LAB_VAULT).Path
if(!(Test-Path -LiteralPath (Join-Path $vault 'MANDI-ISOLATED-LAB.json') -PathType Leaf)){throw 'Isolated lab approval missing'}
$s=Get-MpComputerStatus
$p=Get-MpPreference
if(!$s.AntivirusEnabled -or !$s.RealTimeProtectionEnabled -or [int]$p.SubmitSamplesConsent -ne 2){throw 'Defender privacy or protection prerequisite failed'}
$root=Join-Path $vault 'retained-47567181901'
if(Test-Path -LiteralPath $root){throw 'Retained directory already exists; do not overwrite'}
$items=@(
 @{kind='bootstrap';version='0.6.10';id=15953150659;zip=$BootstrapZip;sha='e61960c564c448001730d5c2668af14c26e7a4c4119b4ae656b25794bcab015e'},
 @{kind='inv01';version='0.6.11';id=15952762435;zip=$Inv01Zip;sha='599754f62e498471f4c909bc6d58bef09fddbaa0d95cb5c4016198936df328dd'}
)
$commit='0898aefea9e7b2ff81244477525c25ac6cbf9b9d'
$inv='050f031660664f166320598606468c39f276990b'
function StreamSha($stream){
 $sha=[Security.Cryptography.SHA256]::Create()
 try{[BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
}
function VerifyArchive($item,$file){
 $zipSha=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
 if($zipSha -cne $item.sha){throw "Artifact ZIP SHA256 mismatch: $($item.kind)"}
 $z=[IO.Compression.ZipFile]::OpenRead($file)
 try{
   $map=[Collections.Generic.Dictionary[string,object]]::new([StringComparer]::OrdinalIgnoreCase)
   foreach($e in $z.Entries){
     $name=$e.FullName
     if($name -match '[\\:]' -or $name.StartsWith('/') -or $name -match '(^|/)(\.\.?)(/|$)' -or $name -match '[\x00-\x1f]'){throw 'Unsafe archive path'}
     if($name.EndsWith('/')){continue}
     if($map.ContainsKey($name)){throw 'Duplicate archive entry'}
     if($name -match '(?i)\.(pem|pfx|key|mandiupdate)$'){throw 'Unexpected key or signed package in retained unsigned output'}
     $map.Add($name,$e)
   }
   if(!$map.ContainsKey('manifest.json') -or !$map.ContainsKey('backend/ManagerServer.exe')){throw 'Missing manifest or backend'}
   if($map['manifest.json'].Length -gt 4194304){throw 'Unexpected manifest size'}
   $reader=[IO.StreamReader]::new($map['manifest.json'].Open())
   try{$m=$reader.ReadToEnd() | ConvertFrom-Json}finally{$reader.Dispose()}
   if($m.format -ne 1 -or $m.kind -cne $item.kind -or $m.version -cne $item.version -or $m.commit -cne $commit -or [string]$m.run -cne '47567181901'){throw 'Retained build provenance mismatch'}
   if(($item.kind -eq 'inv01' -and $m.invCommit -cne $inv) -or ($item.kind -eq 'bootstrap' -and $null -ne $m.invCommit)){throw 'INV-01 provenance mismatch'}
   $entries=@($m.files.PSObject.Properties)
   if($entries.Count -ne ($map.Count-1)){throw 'Manifest inventory mismatch'}
   foreach($property in $entries){
     $name=$property.Name;$record=$property.Value
     if($name -ieq 'manifest.json' -or !$map.ContainsKey($name)){throw 'Manifest lists invalid entry'}
     $entry=$map[$name]
     if($entry.FullName -cne $name -or $entry.Length -ne $record.bytes -or $record.sha256 -cnotmatch '^[a-f0-9]{64}$'){throw 'Manifest metadata mismatch'}
     $stream=$entry.Open()
     try{if((StreamSha $stream) -cne $record.sha256){throw "File SHA256 mismatch: $name"}}finally{$stream.Dispose()}
   }
   if($item.kind -eq 'bootstrap' -and !@($entries | Where-Object {$_.Name.StartsWith('fixture/Businesses/')}).Count){throw 'Missing synthetic fixture'}
   return @{kind=$item.kind;version=$item.version;artifactId=$item.id;zipSha256=$zipSha;backendSha256=$m.files.'backend/ManagerServer.exe'.sha256;files=$entries.Count;sourceCommit=$commit;sourceRun='47567181901';status='VERIFIED_UNSIGNED_INPUT_NOT_RELEASE'}
 }finally{$z.Dispose()}
}
New-Item -ItemType Directory -Path $root | Out-Null
try{
 $receipts=@()
 foreach($item in $items){
   $src=(Resolve-Path -LiteralPath $item.zip).Path
   $dst=Join-Path $root "$($item.kind).zip"
   Copy-Item -LiteralPath $src -Destination $dst
   $receipts+=VerifyArchive $item $dst
 }
 @{decision='QUARANTINED_UNSIGNED_INPUTS_NOT_RELEASE';utc=[DateTime]::UtcNow.ToString('o');artifacts=$receipts;defenderScanPerformed=$false;signingPerformed=$false;releaseAuthorized=$false} | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $root 'REUSE-RECEIPT.json') -Encoding UTF8
 Write-Host 'Verified retained unsigned inputs. No files executed or authorized for installation.'
 Write-Host (Join-Path $root 'REUSE-RECEIPT.json')
}catch{
 # Keep suspect bytes quarantined for diagnosis; no approval receipt or execution.
 Write-Host 'BLOCKED: retained input verification failed. Do not install or use these files.'
 throw
}
