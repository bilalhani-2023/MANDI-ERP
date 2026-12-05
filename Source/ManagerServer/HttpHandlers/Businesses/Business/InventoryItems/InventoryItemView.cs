using System;
using System.Linq;
using System.Net;
using ManagerServer.Helpers;
using ManagerServer.Model;
using ManagerServer.Api.Businesses.Business.InventoryItems;
using ManagerServer.Attributes;
using ManagerServer.Globalization;

namespace ManagerServer.HttpHandlers.Businesses.Business.InventoryItems
{
    [ProtoContract]
    [Title(nameof(Strings.InventoryItem))]
    [Guide("The *Inventory Item* view displays comprehensive information about a specific inventory item in your system.")]
    [Guide("This view provides a complete overview of the item's details, including its *code*, *name*, *description*, *unit of measurement*, and current pricing information.")]
    [Header("Available Actions")]
    [Guide("From this view, you can perform several actions:")]
    [Guide("• Click the **Edit** button to modify the item's details, such as name, description, or pricing")]
    [Guide("• View all transactions related to this inventory item to track its movement and usage")]
    [Guide("• Manage file attachments to store documents, images, or other files related to the item")]
    [Guide("• Access quantity information to see current *stock levels*, *items on order*, and *reserved quantities*")]
    [Header("Key Information")]
    [Guide("The view displays essential information such as the item's *purchase price* and *sale price*, helping you monitor profitability at a glance.")]
    [Guide("You can also see the item's current *quantity on hand* and track inventory movements through the transaction history.")]
    [LinkGuide("Learn more about editing inventory items:", typeof(InventoryItemForm))]
    internal sealed class InventoryItemView : DefaultView<GetInventoryItemView>
    {
        protected override void RenderAdditionalOverview()
        {
            // Content-only requests bypass the normal BusinessTemplate permission gate.
            // This screen-only enhancement never adds financial data to print/API output.
            if (ContentOnly == true || ContentOnlyForIframe == true ||
                !GetCurrentUserPermissions(Business).CanView(GetType().Namespace)) return;
            var database = ApplicationData.Businesses.Get(Business);
            var item = database?.SingleOrDefault<InventoryItem>(Key);
            if (item == null) return;

            // Use the same authoritative quantity readers as the native inventory list.
            // One reader per request reuses its physical, delivery and reservation calculations.
            // Quantity readers access ApplicationData through the active request services.
            var reader = new InventoryItems() { Business = Business, HttpContext = this.HttpContext };
            var rows = new[] { item };
            var physical = reader.GetQtyOnHand(rows)[0];
            var owned = reader.GetQtyOwned(rows)[0];
            var reserved = reader.GetQtyReserved(rows)[0];
            var delivery = reader.GetQtyToDeliver(rows)[0];
            var available = reader.GetQtyAvailable(rows)[0];
            var timestamp = database.GetImage(item.Key);
            var name = item.ItemName ?? item.GetName();
            var unit = string.IsNullOrWhiteSpace(item.UnitName) ? "وحدة" : item.UnitName;
            var categoryFields = database.OfType<TextCustomField>()
                .Where(x => x.Placement != null && x.Placement.Contains(new Guid("0dbdbf8a-d80c-48e6-b453-bb7862445b7c")))
                .Where(x => string.Equals(x.Name, "Category", StringComparison.OrdinalIgnoreCase) || x.Name == "التصنيف").ToArray();
            var category = "غير مصنف";
            if (categoryFields.Length == 1 && item.CustomFields2?.Strings != null &&
                item.CustomFields2.Strings.TryGetValue(categoryFields[0].Key, out var categoryValue) && !string.IsNullOrWhiteSpace(categoryValue))
                category = categoryValue.Trim();
            if (item.MandiCategory.HasValue) category = MandiCategoryRules.Path(item.MandiCategory.Value, database.OfType<MandiInventoryCategory>().ToDictionary(x => x.Key));
            var desired = item.GetQtyDesired();
            string E(string value) => WebUtility.HtmlEncode(value ?? string.Empty);
            string Q(decimal value) => E(value.TrimTrailingZeroes().ToString());
            string Quantity(decimal value) => "<b dir='ltr'>" + Q(value) + "</b><small> " + E(unit) + "</small>";
            string Link(BusinessTemplate target, string label)
            {
                target.Referrer = this.ToUrl();
                return "<a class='mi-link' href='" + E(target.ToUrl()) + "'>" + E(label) + "</a>";
            }
            string State() => item.Inactive ? "غير نشط" : available <= 0m ? "غير متاح للبيع" :
                desired.HasValue && available < desired.Value ? "أقل من حد الطلب" : "متاح للبيع";
            string Metric(string label, decimal value, string extra, bool primary = false)
                => "<div class='mi-metric" + (primary ? " mi-primary" : "") + "'><span>" + E(label) + "</span><div class='mi-value" + (value < 0m ? " mi-negative" : "") + "'>" + Quantity(value) + "</div>" + extra + "</div>";

            Write(@"<style>
#mandi-item-profile{direction:rtl;margin:12px;padding:20px;max-width:1100px;margin-inline:auto;border:1px solid var(--border);border-radius:12px;background:var(--card);color:var(--card-foreground);font-family:inherit}
#mandi-item-profile .mi-head{display:flex;gap:16px;align-items:center;flex-wrap:wrap}
#mandi-item-profile .mi-photo{width:132px;height:132px;flex:0 0 132px;border:1px solid var(--border);border-radius:10px;background:var(--muted);display:grid;place-items:center;overflow:hidden;text-align:center}
#mandi-item-profile .mi-photo img{width:100%;height:100%;object-fit:contain;padding:5px;background:#fff}
#mandi-item-profile .mi-ident{flex:1;min-width:160px;overflow-wrap:anywhere}
#mandi-item-profile .mi-name{font-size:26px;font-weight:700;margin:0 0 6px}
#mandi-item-profile .mi-meta{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:14px;line-height:1.7}
#mandi-item-profile .mi-state{font-size:12px;font-weight:600;margin-top:8px;display:inline-block;padding:4px 8px;border:1px solid var(--border);border-radius:6px}
#mandi-item-profile .mi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:9px;margin-top:15px}
#mandi-item-profile .mi-metric{padding:16px;border:1px solid var(--border);border-radius:10px;min-width:0;background:var(--card)}
#mandi-item-profile .mi-primary{background:var(--muted);border-inline-start:4px solid #347662}
#mandi-item-profile .mi-metric span,#mandi-item-profile small{font-size:13px;opacity:.85}
#mandi-item-profile .mi-value{font-size:30px;font-variant-numeric:tabular-nums;margin:4px 0;overflow-wrap:anywhere}
#mandi-item-profile .mi-negative{color:#b91c1c}
#mandi-item-profile .mi-link{display:inline-block;text-decoration:underline;text-underline-offset:3px;font-size:13px;line-height:1.5}
#mandi-item-profile .mi-secondary{display:flex;flex-wrap:wrap;gap:8px 18px;margin-top:12px;padding-top:10px;border-top:1px solid var(--border);font-size:14px}
#mandi-item-profile .mi-note{font-size:12px;margin-top:9px;opacity:.75}
@media(max-width:480px){#mandi-item-profile{margin:6px;padding:10px}#mandi-item-profile .mi-photo{width:80px;height:80px;flex-basis:80px}#mandi-item-profile .mi-grid{grid-template-columns:repeat(2,minmax(0,1fr))}#mandi-item-profile .mi-value{font-size:18px}}
@media print{#mandi-item-profile{display:none!important}}
</style><section id='mandi-item-profile' dir='rtl' class='print:hidden' aria-label='بطاقة الصنف المركزية'><div class='mi-head'>");
            if (timestamp.HasValue)
            {
                var image = new InventoryItems() { Business = Business, ContentOnly = true };
                Write("<div class='mi-photo'><img decoding='async' loading='lazy' alt='" + E(name) + "' src='" + E(image.ToUrl() + "&Image=" + item.Key + "&Timestamp=" + timestamp.Value) + "'></div>");
            }
            else Write("<div class='mi-photo'><div><b>▧</b><br><small>بدون صورة</small></div></div>");
            Write("<div class='mi-ident'><small>بطاقة الصنف المركزية</small><h2 class='mi-name'>" + E(name) + "</h2><div class='mi-meta'><span>الكود: <b>" + E(string.IsNullOrWhiteSpace(item.ItemCode) ? "غير محدد" : item.ItemCode) + "</b></span><span>التصنيف: <b>" + E(category) + "</b></span><span>الوحدة: <b>" + E(unit) + "</b></span></div><span class='mi-state observer:blur-sm observer:hover:blur-none'>" + E(State()) + "</span></div></div>");
            Write("<div class='observer:blur-sm observer:hover:blur-none'><div class='mi-grid'>");
            Write(Metric("المتاح للبيع", available, "<small>بعد الالتزامات والحجز</small>", true));
            Write(Metric("الموجود فعلياً", physical.Item1, Link(physical.Item2, "عرض توزيع المخازن")));
            Write(Metric("المملوك محاسبياً", owned.Item1, Link(owned.Item2, "حركات الملكية")));
            Write("</div><div class='mi-secondary'><div>محجوز: " + Quantity(reserved.Item1) + " · " + Link(reserved.Item2, "التفاصيل") + "</div><div>بانتظار التسليم: " + Quantity(delivery.Item1) + " · " + Link(delivery.Item2, "التفاصيل") + "</div>");
            if (desired.HasValue) Write("<div>الكمية المطلوبة للمخزون: " + Quantity(desired.Value) + "</div>");
            Write("</div><details open style='margin-top:16px'><summary style='cursor:pointer;font-weight:bold'>الرصيد الفعلي حسب المخزن</summary>");
            var locations = InventoryItemQtyOnHand.ReadLocationBalances(database, item.Key);
            var defaultLocation = database.Single<DefaultInventoryLocation>();
            if (locations.Length == 0) Write("<p class='mi-note'>لا توجد حركات مخزنية لهذا الصنف.</p>");
            else
            {
                Write("<table style='width:100%;margin-top:8px;font-size:12px'><thead><tr><th style='text-align:start'>المخزن</th><th style='text-align:start'>الموجود فعلياً</th><th style='text-align:start'>الحركات</th></tr></thead><tbody>");
                foreach (var location in locations)
                    Write("<tr style='border-top:1px solid var(--border)'><td style='padding:7px'>" + E(location.Item1?.Name ?? defaultLocation.GetName()) + "</td><td>" + Quantity(location.Item2) + "</td><td>" + Link(new InventoryItemQtyOnHandTransactions() { Business = Business, InventoryItem = item.Key, InventoryLocation = location.Item1?.Key }, "عرض") + "</td></tr>");
                Write("</tbody></table>");
                if (locations.Sum(x => x.Item2) != physical.Item1)
                    Write("<p class='mi-note mi-negative'>تنبيه: مجموع المواقع لا يطابق الرصيد الفعلي الإجمالي. راجع تقرير المخزون قبل الاعتماد.</p>");
            }
            Write("<p class='mi-note'>الأرصدة في هذا الجدول فعلية فقط، دون تخصيص الحجوزات حسب المخزن.</p></details></div>");
            Write("<div class='mi-secondary'><b>وحدات التعبئة</b><span>الوحدة الأساسية: " + E(unit) + " = 1</span>");
            foreach (var pack in item.MandiPackagingUnits ?? Array.Empty<InventoryItem.MandiPackagingUnit>())
                if (pack != null && !string.IsNullOrWhiteSpace(pack.MandiUnitName) && pack.MandiFactor > 0m)
                    Write("<span>1 " + E(pack.MandiUnitName) + " = " + Q(pack.MandiFactor) + " " + E(unit) + "</span>");
            Write("</div>");
            if (GetCurrentUserPermissions(Business).CanView(typeof(Suppliers.Suppliers).Namespace))
            {
                var preferred = database.SingleOrDefault<Supplier>(item.MandiPreferredSupplier);
                Write("<div class='mi-secondary'><b>المورد المفضل:</b> " + E(preferred?.GetName() ?? "غير محدد") + "</div>");
            }
            var canEditPhotos = GetCurrentUserPermissions(Business).CanUpdate(GetType().Namespace);
            var photos = ApplicationData.Businesses.GetMandiItemPhotos(Business, item.Key);
            string PhotoUrl(Guid photo, bool thumbnail = false) => E(new MandiInventoryPhoto { Business = Business, Item = item.Key, Photo = photo, Thumbnail = thumbnail }.ToUrl());
            Write("<details style='margin-top:12px'><summary style='cursor:pointer;font-weight:bold'>معرض صور الصنف (" + (photos.Length + (timestamp.HasValue ? 1 : 0)) + ")</summary>");
            Write("<p class='mi-note'>الصورة أعلى البطاقة هي الصورة الرئيسية المستخدمة في قائمة الأصناف والفواتير.</p><div style='display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,160px));gap:10px'>");
            foreach (var photo in photos)
            {
                var url = PhotoUrl(photo);
                Write("<div style='border:1px solid var(--border);border-radius:8px;padding:7px'><a href='" + url + "' target='_blank' rel='noopener'><img style='width:100%;height:110px;object-fit:contain;background:#fff' loading='lazy' decoding='async' alt='صورة إضافية' src='" + PhotoUrl(photo, true) + "'></a>");
                if (canEditPhotos)
                    Write("<form method='post' hx-boost='false' action='" + url + "' style='display:grid;gap:4px;margin-top:5px'><button class='btn btn-outline' name='action' value='primary'>تعيين رئيسية</button><button class='btn btn-outline' name='action' value='delete' onclick=\"return confirm('حذف هذه الصورة؟')\">حذف</button></form>");
                Write("</div>");
            }
            Write("</div>");
            if (canEditPhotos)
                Write("<form method='post' hx-boost='false' enctype='multipart/form-data' action='" + PhotoUrl(Guid.Empty) + "' style='margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;align-items:center'><input type='hidden' name='action' value='add'><input type='file' name='photo' accept='image/jpeg,image/png' multiple required><button type='submit' class='btn btn-outline'>إضافة الصور</button></form><small>JPEG أو PNG، حتى 4 صور دفعة واحدة، 5 ميغابايت للصورة، 12 صورة إضافية.</small>");
            if (canEditPhotos && timestamp.HasValue)
                Write("<form method='post' hx-boost='false' action='" + PhotoUrl(Guid.Empty) + "' style='margin-top:8px'><button class='btn btn-outline' name='action' value='delete-primary' onclick=\"return confirm('حذف الصورة الرئيسية؟ ستصبح أول صورة سليمة رئيسية إن وجدت.')\">حذف الرئيسية</button></form>");
            if (canEditPhotos)
            {
                Write("<details style='margin-top:8px'><summary>سجل إدارة الصور — آخر 30 حركة</summary><table style='width:100%;font-size:12px'><thead><tr><th>الوقت UTC</th><th>المستخدم</th><th>العملية</th></tr></thead><tbody>");
                foreach (var entry in ApplicationData.Businesses.GetMandiItemPhotoAudit(Business, item.Key))
                {
                    var operation = entry.Action switch { "add-primary" => "إضافة رئيسية", "add-secondary" => "إضافة صورة", "retain-previous-primary" => "حفظ الرئيسية السابقة", "promote-primary" => "تعيين رئيسية", "delete-secondary" => "حذف إضافية", "promote-after-delete" => "تعيين بديل", "delete-primary" => "حذف رئيسية", _ => entry.Action };
                    Write("<tr><td>" + E(new DateTime(entry.Timestamp, DateTimeKind.Utc).ToString("yyyy-MM-dd HH:mm:ss")) + "</td><td>" + E(entry.User) + "</td><td>" + E(operation) + "</td></tr>");
                }
                Write("</tbody></table></details>");
            }
            Write("</details>");
            Write("<p class='mi-note'>الملخص إجمالي الشركة. التفاصيل المحاسبية الأصلية والمرفقات أدناه.</p></section>");
        }
    }
}
