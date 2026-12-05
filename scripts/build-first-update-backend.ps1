param([Parameter(Mandatory)][ValidateSet('bootstrap','inv01')][string]$Kind)
$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne 'true'){throw 'CI only'}
function Check($message){if($LASTEXITCODE -ne 0){throw $message}}
$out=Join-Path (Get-Location) "delivery-build/$Kind"
New-Item -ItemType Directory -Force $out | Out-Null
$version='0.6.10'
if($Kind -eq 'inv01'){
 $version='0.6.11'
 $inv='050f031660664f166320598606468c39f276990b'
 $paths=@('Source/ManagerServer/HttpHandlers/Businesses/Business/InventoryItems/InventoryItems.cs','Source/ManagerServer/wwwroot/resources/custom/mandi-catalog-v068.css','Source/ManagerServer/wwwroot/resources/custom/mandi-catalog-v068.js')
 git checkout $inv -- @paths
 Check 'Accepted INV-01 files unavailable'
 foreach($file in $paths){if((git rev-parse "$($inv):$file") -ne (git hash-object $file)){throw "INV-01 source mismatch: $file"}}
 $projects=@(Get-ChildItem Source/MandiTests -Recurse -Filter '*.csproj')
 if($projects.Count -ne 6){throw 'Expected six regression projects'}
 foreach($project in $projects){dotnet run --project $project.FullName -c Release;Check "Regression failed: $($project.Name)"}
 $js=@(Get-ChildItem Source/MandiTests -Filter '*.test.cjs')
 if($js.Count -ne 5){throw 'Expected five JS regression suites'}
 foreach($test in $js){node $test.FullName;Check "Regression failed: $($test.Name)"}
 python -m unittest discover -s Tests -p 'test_*.py' -v
 Check 'Source regressions failed'
}else{
 $env:MANDI_CI_FIXTURE_EXPORT=Join-Path $out 'fixture'
 $fixtureProject=@(Get-ChildItem Source/MandiTests/InventoryPersistence -Filter '*.csproj')
 if($fixtureProject.Count -ne 1){throw 'Fixture project missing'}
 dotnet run --project $fixtureProject[0].FullName -c Release
 Check 'Native accounting fixture failed'
 Remove-Item Env:MANDI_CI_FIXTURE_EXPORT
}
# Do not clean bin/obj between test and publish. Restore exact RID first, then incremental publish.
dotnet restore Source/ManagerServer/ManagerServer.csproj -r win-x64 /p:SelfContained=true /p:PublishSingleFile=true "/p:Version=$version"
Check 'Backend restore failed'
dotnet publish Source/ManagerServer/ManagerServer.csproj -c Release -r win-x64 --self-contained true /p:PublishSingleFile=true "/p:Version=$version" --no-restore -o (Join-Path $out 'backend')
Check 'Backend publish failed'
python scripts/first-update-build-manifest.py write $Kind $out
Check 'Build manifest failed'
