# MANDI ERP — أداة إنشاء هوية التوقيع الداخلية (Windows PowerShell 5.1+)
# لا تثبّت البرنامج ولا تفتح بياناته ولا تغيّر ثقة Windows.
$ErrorActionPreference='Stop'
$repo='bilalhani-2023/MANDI-ERP'
$dir=Join-Path $env:LOCALAPPDATA 'MANDI ERP Development Trust'
function Say([string]$s){Write-Host $s}
function Sha($cert){
 $h=[Security.Cryptography.SHA256]::Create()
 try{[BitConverter]::ToString($h.ComputeHash($cert.RawData)).Replace('-','').ToLowerInvariant()}finally{$h.Dispose()}
}
function Plain([Security.SecureString]$s){
 $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
 try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}
}
try{
 Say 'MANDI ERP | إعداد التوقيع الداخلي — مرة واحدة'
 if(!(Get-Command node -ErrorAction SilentlyContinue)){throw 'يلزم تثبيت Node.js LTS المجاني من https://nodejs.org ثم إعادة فتح الأداة.'}
 if(!(Test-Path -LiteralPath $dir)){
   New-Item -ItemType Directory $dir | Out-Null
   $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
   $acl=Get-Acl -LiteralPath $dir
   $acl.SetAccessRuleProtection($true,$false)
   $acl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
   Set-Acl -LiteralPath $dir -AclObject $acl
   $pw=Read-Host 'اختر كلمة مرور قوية لحفظ نسخة الشهادة والمفتاح (12 حرفاً على الأقل)' -AsSecureString
   if($pw.Length -lt 12){throw 'كلمة المرور قصيرة. لم يتم إنشاء المفاتيح؛ راجع المجلد قبل إعادة المحاولة.'}
   # Node receives password via stdin; never put passwords or private keys on a command line.
   $secret=Plain $pw
   try{
     $json=$secret | node -e "const c=require('crypto'),fs=require('fs');const pass=fs.readFileSync(0,'utf8').replace(/\r?\n$/,'');const k=c.generateKeyPairSync('ed25519');console.log(JSON.stringify({privatePem:k.privateKey.export({type:'pkcs8',format:'pem',cipher:'aes-256-cbc',passphrase:pass}),publicPem:k.publicKey.export({type:'spki',format:'pem'}),fingerprint:c.createHash('sha256').update(k.publicKey.export({type:'spki',format:'der'})).digest('hex')}));"
     if($LASTEXITCODE -ne 0){throw 'تعذر إنشاء مفتاح التحديث.'}
     $key=$json | ConvertFrom-Json
     [IO.File]::WriteAllText((Join-Path $dir 'dev-private-encrypted.pem'),$key.privatePem,[Text.UTF8Encoding]::new($false))
     [IO.File]::WriteAllText((Join-Path $dir 'dev-public.pem'),$key.publicPem,[Text.UTF8Encoding]::new($false))
     $cert=New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=MANDI ERP Internal Development' -CertStoreLocation Cert:\CurrentUser\My -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddYears(1)
     Export-PfxCertificate -Cert $cert -FilePath (Join-Path $dir 'dev-publisher.pfx') -Password $pw | Out-Null
     Export-Certificate -Cert $cert -FilePath (Join-Path $dir 'dev-publisher.cer') | Out-Null
     @{purpose='internal-development-only';updateKeySha256=$key.fingerprint;certificateSha256=(Sha $cert)} | ConvertTo-Json | Set-Content (Join-Path $dir 'public-fingerprints.json') -Encoding utf8
   }finally{$secret=$null;$json=$null;$key=$null}
 }else{
   Say 'تم العثور على هوية موجودة. لن يتم استبدالها أو تدويرها.'
   foreach($f in @('dev-private-encrypted.pem','dev-public.pem','dev-publisher.pfx','dev-publisher.cer','public-fingerprints.json')){
     if(!(Test-Path -LiteralPath (Join-Path $dir $f) -PathType Leaf)){throw 'الهوية الموجودة غير مكتملة أو من إصدار سابق. لا تحذفها؛ اطلب المراجعة.'}
   }
   $pw=Read-Host 'أدخل كلمة مرور الهوية الموجودة' -AsSecureString
 }
 $receipt=Get-Content (Join-Path $dir 'public-fingerprints.json') -Raw | ConvertFrom-Json
 $cert=[Security.Cryptography.X509Certificates.X509Certificate2]::new((Join-Path $dir 'dev-publisher.cer'))
 if((Sha $cert) -ne $receipt.certificateSha256){throw 'بصمة الشهادة لا تطابق الهوية.'}
 $pfxData=Get-PfxData -FilePath (Join-Path $dir 'dev-publisher.pfx') -Password $pw
 if(@($pfxData.EndEntityCertificates).Count -ne 1 -or (Sha $pfxData.EndEntityCertificates[0]) -ne $receipt.certificateSha256){throw 'ملف الشهادة الخاصة لا يطابق البصمة.'}
 $secret=Plain $pw
 try{
   $raw=$secret | node -e "const c=require('crypto'),fs=require('fs');const pass=fs.readFileSync(0,'utf8').replace(/\r?\n$/,'');const k=c.createPrivateKey({key:fs.readFileSync(process.argv[1]),passphrase:pass});if(k.asymmetricKeyType!=='ed25519')throw Error('Wrong key');console.log(JSON.stringify({pem:k.export({type:'pkcs8',format:'pem'}),fingerprint:c.createHash('sha256').update(c.createPublicKey(k).export({type:'spki',format:'der'})).digest('hex')}));" (Join-Path $dir 'dev-private-encrypted.pem')
   if($LASTEXITCODE -ne 0){throw 'تعذر فتح المفتاح المشفر. تحقق من كلمة المرور.'}
   $decrypted=$raw | ConvertFrom-Json
   if($decrypted.fingerprint -ne $receipt.updateKeySha256){throw 'بصمة المفتاح لا تطابق الهوية.'}
   Say 'تم التحقق من الهوية. الملف التالي عام ويمكن إرساله للمساعد:'
   Get-Content (Join-Path $dir 'public-fingerprints.json')
   Say "المجلد: $dir"
   Say 'احتفظ بنسخة احتياطية مشفرة من المجلد وكلمة المرور في مكان آمن.'
   $answer=Read-Host 'هل تسمح برفع مفاتيح التوقيع إلى GitHub Actions Secrets في مستودعك الخاص؟ اكتب YES للموافقة'
   if($answer -ceq 'YES'){
     if(!(Get-Command gh -ErrorAction SilentlyContinue)){throw 'يلزم GitHub CLI المجاني من https://cli.github.com ثم إعادة فتح الأداة والموافقة.'}
     # Owner controls repository and must have reviewed workflow/write permissions.
     & gh auth status --hostname github.com
     if($LASTEXITCODE -ne 0){& gh auth login --hostname github.com --web --git-protocol https; if($LASTEXITCODE -ne 0){throw 'لم يكتمل تسجيل الدخول.'}}
     $infoRaw=& gh repo view $repo --json nameWithOwner,visibility,viewerPermission
     if($LASTEXITCODE -ne 0){throw 'تعذر التحقق من صلاحيات المستودع.'}
     $info=$infoRaw | ConvertFrom-Json
     if($info.nameWithOwner -ne $repo -or $info.visibility -ne 'PRIVATE' -or $info.viewerPermission -ne 'ADMIN'){throw 'يلزم حساب مدير للمستودع الخاص المحدد.'}
     $existing=& gh secret list --repo $repo --json name
     if($LASTEXITCODE -ne 0){throw 'تعذر التحقق من أسماء الأسرار.'}
     $names=@(($existing | ConvertFrom-Json) | ForEach-Object {$_.name})
     if(@($names | Where-Object {$_ -in @('MANDI_DEV_SIGNING_KEY','MANDI_DEV_WINDOWS_PFX','MANDI_DEV_WINDOWS_PFX_PASSWORD')}).Count){
       $confirm=Read-Host 'توجد أسرار توقيع مسبقة. لا تستبدلها إلا إن كانت تخص نفس الهوية. اكتب SAME-KEYS لإعادة رفع الهوية نفسها'
       if($confirm -cne 'SAME-KEYS'){throw 'تم إلغاء الرفع دون تغيير الأسرار.'}
     }
     $decrypted.pem | & gh secret set MANDI_DEV_SIGNING_KEY --repo $repo
     if($LASTEXITCODE -ne 0){throw 'تعذر رفع مفتاح التحديث.'}
     [Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $dir 'dev-publisher.pfx'))) | & gh secret set MANDI_DEV_WINDOWS_PFX --repo $repo
     if($LASTEXITCODE -ne 0){throw 'تعذر رفع الشهادة.'}
     # CI strips the single newline appended by the PowerShell stdin pipeline from the password.
     $secret | & gh secret set MANDI_DEV_WINDOWS_PFX_PASSWORD --repo $repo
     if($LASTEXITCODE -ne 0){throw 'تعذر رفع كلمة مرور الشهادة.'}
     Say 'تم رفع الأسرار الثلاثة إلى GitHub. لا ترسلها في المحادثة. أرسل فقط public-fingerprints.json.'
   }else{Say 'لم يتم رفع أي أسرار. يمكنك إعادة فتح الأداة لاحقاً.'}
 }finally{$secret=$null;$raw=$null;$decrypted=$null;$pw=$null}
}catch{Write-Host $_.Exception.Message -ForegroundColor Red}
finally{Read-Host 'اضغط Enter للإغلاق' | Out-Null}
