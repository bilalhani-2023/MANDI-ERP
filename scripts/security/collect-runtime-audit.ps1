param([Parameter(Mandatory)][datetime]$StartUtc,[Parameter(Mandatory)][string]$Evidence)
$ErrorActionPreference='Stop'
# Read-only WFP audit collector. Does not change firewall, auditing policy or Windows protection.
$events=@(Get-WinEvent -FilterHashtable @{LogName='Security';StartTime=$StartUtc.ToLocalTime();Id=5156,5157,4688} -ErrorAction Stop)
$records=@()
foreach($e in $events){
 $xml=[xml]$e.ToXml();$fields=@{};foreach($d in $xml.Event.EventData.Data){$fields[$d.Name]=$d.'#text'}
 if($e.Id -in 5156,5157){
  $records+=@{id=$e.Id;recordId=$e.RecordId;utc=$e.TimeCreated.ToUniversalTime().ToString('o');pid=$fields.ProcessID;application=$fields.Application;direction=$fields.Direction;source=$fields.SourceAddress;destination=$fields.DestAddress;port=$fields.DestPort;protocol=$fields.Protocol}
 }elseif($e.Id -eq 4688){
  # Do not record command line: it could contain secrets.
  $records+=@{id=$e.Id;recordId=$e.RecordId;utc=$e.TimeCreated.ToUniversalTime().ToString('o');pid=$fields.NewProcessId;parentPid=$fields.ProcessId;application=$fields.NewProcessName}
 }
}
$profiles=@(Get-NetFirewallProfile | Select-Object Name,Enabled,DefaultOutboundAction)
@{startUtc=$StartUtc.ToUniversalTime().ToString('o');endUtc=(Get-Date).ToUniversalTime().ToString('o');records=$records;firewallProfiles=$profiles;limitations='Needs reviewer correlation to full process tree, successful loopback control, firewall enforcement and complete startup/update window. Empty log is not a pass.'} | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $Evidence 'wfp-runtime-raw.json')
if(!@($records | Where-Object {$_.id -in 5156,5157}).Count -or !@($records | Where-Object {$_.id -eq 4688}).Count){throw 'SEC-05 BLOCKED: WFP or process creation evidence absent'}
