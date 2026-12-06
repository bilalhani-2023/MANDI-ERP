# PM-008 — دليل التطوير المحلي للمبرمج المخول

## المتطلبات
- Git، .NET SDK 10، PowerShell 7 (مجانية). Linux: libseccomp2 وLandlock ABI 3 أو أحدث لعامل الصور؛ يجب أن تفشل المعالجة بأمان عند غيابها. Windows: التشغيل المحلي الاصطناعي ممكن، لكن عزل عامل الصور على مستوى النظام وقبول Windows الأمني لا يزالان بوابة منفصلة.
- Node.js 22 للاختبارات الحالية، Chromium لاختبار المتصفح. لا تحتاج Codespaces أو Codex أو اشتراكاً إضافياً.
- استنسخ المستودع الخاص بصلاحية GitHub المصرح بها. لا تضع رمز الوصول أو كلمات المرور في الأوامر أو الملفات المتتبعة.

```sh
git clone https://github.com/bilalhani-2023/MANDI-ERP.git
cd MANDI-ERP
git switch p0/combined-acceptance
pwsh -NoProfile -File scripts/start-local-development.ps1
```

اختر كلمة مرور لمدير الشركة الاصطناعية فقط عند التشغيل الأول. افتح http://127.0.0.1:15994 وسجّل الدخول باسم administrator. Ctrl+C للإيقاف. البيانات في Data/LocalDevelopment منفصلة تماماً عن Data/Development في Codespaces وعن البرنامج المثبت. لا تستورد بيانات حقيقية. يحفظ السكربت البيانات الموجودة ولا يعيد توليدها. لا تغير المنفذ إلى عنوان خارجي. السكربت يرفض ملفات المصدر غير المحفوظة في Git أو مسار بيانات غير معروف. التزام التطوير المحلي لا يعني اعتماد النشر؛ لا تروّج أي مرشح دون الإذن والاختبارات.

## تثبيت المتطلبات
استخدم المواقع الرسمية المجانية: [Git](https://git-scm.com/downloads)، [SDK .NET 10](https://dotnet.microsoft.com/download/dotnet/10.0)، [PowerShell](https://learn.microsoft.com/powershell/scripting/install/installing-powershell)، [Node.js](https://nodejs.org/). ثبّت SDK وليس Runtime وحده. بعد التثبيت تحقق من git --version وdotnet --list-sdks وpwsh --version وnode --version. لا تستخدم حزم تشغيل مجهولة. Linux يتطلب أيضاً libseccomp2 ونسخة kernel تدعم Landlock. دليل التشغيل ليس دليلاً على اعتماد Windows أو macOS الأمني.

## الهيكلية
| المسار | المسؤولية |
| --- | --- |
| Source/ManagerServer/Program.cs و HttpServer.cs | تهيئة الخادم وطبقة HTTP |
| Source/ManagerServer/HttpHandlers | واجهات HTML ونماذج الطلبات |
| Source/ManagerServer/Model | كائنات الأعمال وبيانات Protobuf |
| Source/ManagerServer/ApplicationData/Businesses/Businesses.cs | المسار الأصلي للكتابة والتدقيق وSQLite |
| Source/ManagerServer/Query/GeneralLedger | احتساب الأستاذ العام من الحركات |
| Source/ManagerServer/Core | قواعد MANDI المشتركة، منع السالب، الصور والاسترداد |
| Source/ManagerServer/Assets/Translations و Globalization | محرك الترجمة الأصلي |
| Source/ManagerDesktop | غلاف Electron والتحديث المحلي؛ ليس ضرورياً لتطوير خادم الويب |
| Source/MandiTests و Tests و scripts | اختبارات القبول ومنع التراجع |
| docs/audit/feature-register.json | مصدر تتبع المتطلبات والأدلة |

كل شركة ملف .manager مستقل. SQLite يحتفظ بكائنات الأعمال وسجل التعديلات والصور؛ لا تعدل الجداول مباشرة لتجاوز المحرك. الحفظ عبر Businesses.Process ينفذ قواعد التحقق داخل قفل الشركة ومعاملة SQLite، ثم يحدث الذاكرة بعد Commit. لا تغير المنطق المحاسبي أو تعيد ترحيل البيانات بلا اختبار. لا تستبدل ملفاً أحدث بنسخة قديمة.

## العمل المشترك
مدير المشروع يحدد مهمة واحدة وفرعاً وSHA أساسياً؛ المبرمج البشري والذكاء الاصطناعي يعملان في فروع/نسخ عمل منفصلة عند التوازي ولا يدفعان إلى الفرع نفسه دون تنسيق. قبل العمل تحقق من git status وgit fetch وSHA. اقرأ الملفات المعنية، أضف اختباراً موجهاً، احفظ التزاماً صغيراً، افتح PR للمراجعة المستقلة، ثم اختبارات شاملة للمرشح الواحد. لا force-push ولا دمج main أو نشر دون قبول. حماية main من إعدادات GitHub: منع الدفع المباشر، طلب PR واعتماد مستقل وفحوص مطلوبة ومنع force-push والحذف؛ يجب أن يفعّلها مسؤول المستودع ويثبتها من الإعدادات (هذا الملف ليس بديلاً عن الحماية الفعلية).

```sh
dotnet run --project Source/MandiTests/InventoryPersistence/InventoryPersistence.csproj -c Debug
dotnet run --project Source/MandiTests/ItemGallery/ItemGallery.csproj -c Debug
node scripts/check-mandi-localization.cjs
node scripts/check-live-acceptance.cjs --self-test
```

شغّل الاختبارات المرتبطة بالتعديل أولاً. اجمع أدلة CI للـSHA النهائي. لا ترفع ملفات البيانات أو المفاتيح أو السجلات الحساسة أو حزم التحديث. لا تستخدم git add . دون مراجعة git diff --cached. لا تضع أسراراً في Git حتى لو كان المستودع خاصاً. الحماية والتوقيع وSEC-01..12 إلزامية. Codespaces تبقى كما هي حتى قبول البديل.
