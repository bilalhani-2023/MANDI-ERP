param([Parameter(Mandatory)][string]$ScanRoot,[Parameter(Mandatory)][string]$Evidence)
$ErrorActionPreference='Stop'
& "$PSScriptRoot/defender-preflight.ps1"
$root=(Resolve-Path -LiteralPath $ScanRoot).Path
$before=Get-MpComputerStatus
$start=(Get-Date)
# A custom scan is only evidence if the operational log contains a matching completed scan.
Start-MpScan -ScanType CustomScan -ScanPath $root
$log='Microsoft-Windows-Windows Defender/Operational'
$deadline=(Get-Date).AddMinutes(15)
$events=@();$matched=$null
do{
 $events=@(Get-WinEvent -FilterHashtable @{LogName=$log;StartTime=$start;Id=1000,1001,1002,1005,1116,1117} -ErrorAction SilentlyContinue)
 $started=@($events | Where-Object {$_.Id -eq 1000 -and $_.ToXml().Contains([Security.SecurityElement]::Escape($root))})
 foreach($e in $started){
   $xml=[xml]$e.ToXml()
   $scanId=@($xml.Event.EventData.Data | Where-Object {$_.Name -match '^Scan ID$'} | ForEach-Object {$_.'#text'})
   if($scanId.Count -ne 1){continue}
   $done=@($events | Where-Object {$_.Id -eq 1001 -and $_.ToXml().Contains($scanId[0])})
   if($done.Count -eq 1){$matched=$done[0];break}
 }
 if(!$matched){Start-Sleep -Seconds 3}
}while(!$matched -and (Get-Date) -lt $deadline)
$after=Get-MpComputerStatus
$threat=@(Get-MpThreatDetection -ErrorAction Stop | Where-Object {$_.InitialDetectionTime -ge $start})
$bad=@($events | Where-Object {$_.Id -in 1002,1005,1116,1117})
$files=@(Get-ChildItem -LiteralPath $root -Recurse -File | Sort-Object FullName | ForEach-Object {@{path=[IO.Path]::GetRelativePath($root,$_.FullName);sha256=(Get-FileHash -LiteralPath $_.FullName).Hash.ToLowerInvariant();bytes=$_.Length}})
@{scanRoot=$root;startedUtc=$start.ToUniversalTime().ToString('o');completedUtc=(Get-Date).ToUniversalTime().ToString('o');definitionBefore=$before.AntivirusSignatureVersion;definitionAfter=$after.AntivirusSignatureVersion;engine=$after.AMEngineVersion;sampleConsent=[int](Get-MpPreference).SubmitSamplesConsent;scanCompleted=[bool]$matched;detectionCount=$threat.Count;badEventCount=$bad.Count;eventXml=@($events | ForEach-Object {$_.ToXml()});inventory=$files} | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $Evidence 'defender-raw.json') -Encoding utf8
if(!$matched -or $threat.Count -or $bad.Count -or !$after.RealTimeProtectionEnabled -or [int](Get-MpPreference).SubmitSamplesConsent -ne 2){throw 'SEC-01 BLOCKED: scan missing, failed or detected threat'}
Write-Host 'Defender custom scan completed; raw evidence saved. Coverage of final installer and extracted payload still must be verified.'
