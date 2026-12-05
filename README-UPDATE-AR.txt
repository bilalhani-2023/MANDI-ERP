حزمة تطوير المصدر فقط — غير معتمدة للتشغيل المحاسبي.
المصدر هو الحزمة السابقة CORE01B + FRONTEND-01، وليس آخر ملفات Codex المحلية.
رقم 0.6.8 مرجع تجريبي مأخوذ من MANDI-V068.txt، وليس إثباتاً لإصدار مثبت.
يتطلب Python 3.10+ لمحرك تحديث المصدر و.NET 10 SDK لبناء مانجر.
من مجلد الحزمة:
python UpdateEngine/engine.py Workspace init Source 0.6.8
python UpdateEngine/engine.py Workspace apply Updates/TRIAL-0.6.9.mandiupdate HASH
استبدل HASH بالبصمة من Updates/TRIAL.sha256.txt بعد التحقق منها عبر مصدر موثوق مستقل.
python UpdateEngine/engine.py Workspace rollback
python Tests/test_update.py
لا يشغل المحرك مانجر ولا يغير بياناته؛ يبدل مؤشر نسخة المصدر فقط. لا تستخدمه للإنتاج.
لا توجد توقيعات رقمية أو ترقية قاعدة بيانات أو مثبت Windows أو مركز تحديث مدمج بعد.
