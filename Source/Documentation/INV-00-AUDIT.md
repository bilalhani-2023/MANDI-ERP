# V4.1 — INV-00: تدقيق المحرك ونقطة القبول

الأساس: مستودع V4.0، الالتزام 2724bfa2c83b4543e22dbb85573ff7525511459a، مصدر V0.6.8 التجريبي. لم تتغير بيانات الأعمال أو سياسة التقييم أو نموذج الترحيل. لا تكامل خارجي.

## خريطة المصدر
- `ManagerServer/Model/InventoryItem.cs`: هوية الصنف، UnitName، سياسة التقييم FIFO/Weighted Average، ReorderPoint وQtyDesired، CustomFields2. لا نموذج تصنيف أصلي في هذا التدقيق؛ يلزم تصميم معرفات وترحيل وصلاحيات INV-01.
- `ManagerServer/HttpHandlers/Businesses/Business/InventoryItems/InventoryItems.cs`: GetQtyOwned من التجميع المحاسبي؛ GetQtyOnHand من الحركات الفيزيائية؛ GetQtyAvailable = الموجود فعلياً − max(0, المطلوب تسليمه) − المحجوز. الأرصدة المعروضة على مستوى الشركة لا المخزن المحدد.
- `ManagerServer/Core/GeneralLedgerTransactions.cs` و`ManagerServer/Core/GeneralLedgerAggregations.cs`: مسار دفتر الأستاذ والتجميعات.
- `ManagerServer/Core/Database.cs`: FindInventoryUnitCost(item, date)؛ لا يثبت وجود تحديد عيني بالتسلسل. لا تعديل للتقييم في هذه المرحلة.
- `ManagerServer/HttpHandlers/Businesses/Business/Autocomplete.cs`: MandiAvailable حسب تاريخ المستند ونطاق الملكية أو المخزن؛ sales-physical يأخذ أصغر الرصيدين. ليس بديلاً عن QtyAvailable التجاري ولا يتضمن كل الحجوزات.
- `ManagerServer/wwwroot/resources/select2vue/select2vue.js`: مؤشر تخصيص الأسطر ومنع الإدخال؛ لقطة واجهة ليست ضماناً نهائياً.
- `ManagerServer/Core/MandiInventoryGuard.cs`: مقارنة الأرصدة اليومية المملوكة والفعلية لكل مخزن عبر الحركات السابقة والمقترحة. يمنع زيادة عجز موجود، لكنه لا يصحح العجز التاريخي ولا يثبت وحده منع كل مسار بديل.
- `ManagerServer/ApplicationData/Businesses/Businesses.cs`: استدعاء الحارس ضمن lock(business) قبل الحفظ وعند عكس المعاملة؛ سجل الإنتاج داخل معاملة SQLite. القفل داخل العملية، لا إثبات لتزامن عدة عمليات مستقلة.
- `ManagerServer/Model/CustomInventoryLocation.cs` و`ManagerServer/HttpHandlers/Businesses/Business/Settings/InventoryLocations/`: مواقع أصلية؛ تحتاج صلاحيات واختبارات إضافية قبل توسيعها.
- `ManagerServer/HttpHandlers/Businesses/Business/Image.cs`: نقطة الوصول للصور الأصلية؛ لم يتم توسيعها أو اعتماد أذونات جديدة.
- `ManagerServer/Model/ProductionOrder.cs` و`ManagerServer/Core/MandiProductionNumber.cs`: أساس الإنتاج وترقيمه؛ لا إثبات تكاليف تسلسلية.

## نتائج تنفيذ التدقيق
- Git fsck --full: خرج بنجاح قبل التغيير.
- Node: line-warning 32/32، preventive-stock 19/19، v066 14/14؛ الإجمالي 65.
- Chromium fixture: 8/8، التصفية لـ50 بطاقة، 40 تكراراً: الوسيط 0.30 ms، p95 1.20 ms؛ ليس اختبار الخادم.
- قياس مساعد تخصيص 1000 سطر، 100 صنف، 10 استعلامات، 40 تكراراً: وسيط 5.89 ms، p95 13.39 ms؛ ليس أداء التطبيق.
- dotnet غير مثبت في بيئة التدقيق. بناء C# وتشغيل التطبيق والاختبارات المحاسبية غير منفذة هنا. لا تغيير لمخطط قاعدة البيانات.

## بوابة القبول على ويندوز (بيانات معزولة فقط)
1. إغلاق المستندات غير المحفوظة وإيقاف مشغل التطوير، ثم تطبيق نقطة التحديث عبر Git.
2. تشغيل Development/Run-Development.cmd والتحقق من نجاح البناء وفتح العمل التجاري على 15994. لا يكفي ظهور صفحة الدخول.
3. حفظ نسخة احتياطية من بيانات الاختبار قبل الاختبارات، وتشغيل Development/Run-Regression.cmd. إن لم يتوفر Node تسجل اختباراته على ويندوز كغير منفذة.
4. في بيانات اختبار مستقلة: استلام 10 وحدات ثم رفض صرف 11؛ إدخال 10 في أول سطر ثم تعطيل الصنف في الثاني؛ تخفيض إلى 7 وإتاحة 3؛ الحذف يعيد الرصيد؛ تحقق من المخازن والشراء برصيد صفر.
5. مقارنة ميزان المراجعة والمركز المالي وقائمة الدخل وقيمة المخزون وتكلفة المبيعات على نسختين من نفس بيانات الاختبار قبل إجراء معاملات اختبار جديدة. أي فرق غير مفسر يمنع القبول.
6. قياس بدء التشغيل البارد والدافئ وفتح العمل التجاري، ثم حفظ سجل البناء والاختبار. قبول المستخدم مطلوب قبل INV-01.

الرجوع: الالتزام 2724bfa قبل هذا التغيير (المصدر فقط، لا تراجع بيانات). لم يتم اعتماد إصدار مستقر أو تنفيذ التصنيفات الأصلية بعد.
