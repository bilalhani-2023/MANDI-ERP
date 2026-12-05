$ErrorActionPreference='Stop'
if(!(Test-Path -LiteralPath 'internal-development-candidate')){Write-Host 'No candidate retained';return}
$vault=(Resolve-Path -LiteralPath $env:MANDI_LAB_VAULT).Path
if(!(Test-Path -LiteralPath (Join-Path $vault 'MANDI-ISOLATED-LAB.json'))){throw 'Unapproved local vault'}
if($vault.StartsWith((Get-Location).Path,[StringComparison]::OrdinalIgnoreCase)){throw 'Vault must be outside source checkout'}
$root=Join-Path $vault "run-$env:GITHUB_RUN_ID"
if(Test-Path -LiteralPath $root){throw 'Retained candidate is immutable; no overwrite'}
New-Item -ItemType Directory $root | Out-Null
$acl=Get-Acl -LiteralPath $root
$acl.SetAccessRuleProtection($true,$false)
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$acl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
Set-Acl -LiteralPath $root -AclObject $acl
Copy-Item -LiteralPath 'internal-development-candidate' -Destination (Join-Path $root 'candidate') -Recurse
Copy-Item -LiteralPath 'first-update-evidence' -Destination (Join-Path $root 'evidence') -Recurse
Copy-Item -LiteralPath 'internal-release-request.json' -Destination (Join-Path $root 'owner-request.json')
@{commit=$env:GITHUB_SHA;run=$env:GITHUB_RUN_ID;repository=$env:GITHUB_REPOSITORY;purpose='quarantine-local-no-delivery'} | ConvertTo-Json | Set-Content (Join-Path $root 'origin.json')
Write-Host 'Retained private local candidate for review. No installer/package uploaded.'
