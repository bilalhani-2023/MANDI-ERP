using System;
using System.Linq;
using System.Collections.Generic;
using ManagerServer.Model;
using ManagerServer.Endpoints;

namespace ManagerServer
{
    // Metadata never posts inventory. Original Qty and base-unit price remain authoritative.
    internal static class MandiLinePackaging
    {
        private sealed record Snapshot(Guid? Item, decimal? BaseQty, string Name, decimal? Factor, decimal? Units, string BaseUnit, string ItemKey);
        private static IEnumerable<Snapshot> Lines(ManagerServer.Model.Object document) => document switch
        {
            SalesInvoice doc => (doc.Lines ?? []).Select(x => new Snapshot(x.Item, x.Qty, x.MandiPackageName, x.MandiPackageFactor, x.MandiPackageQuantity, x.MandiPackageBaseUnit, x.MandiPackageItemKey)),
            PurchaseInvoice doc => (doc.Lines ?? []).Select(x => new Snapshot(x.Item, x.Qty, x.MandiPackageName, x.MandiPackageFactor, x.MandiPackageQuantity, x.MandiPackageBaseUnit, x.MandiPackageItemKey)),
            SalesOrder doc => (doc.Lines ?? []).Select(x => new Snapshot(x.Item, x.Qty, x.MandiPackageName, x.MandiPackageFactor, x.MandiPackageQuantity, x.MandiPackageBaseUnit, x.MandiPackageItemKey)),
            PurchaseOrder doc => (doc.Lines ?? []).Select(x => new Snapshot(x.Item, x.Qty, x.MandiPackageName, x.MandiPackageFactor, x.MandiPackageQuantity, x.MandiPackageBaseUnit, x.MandiPackageItemKey)),
            DeliveryNote doc => (doc.Lines ?? []).Select(x => new Snapshot(x.Item, x.Qty, x.MandiPackageName, x.MandiPackageFactor, x.MandiPackageQuantity, x.MandiPackageBaseUnit, x.MandiPackageItemKey)),
            GoodsReceipt doc => (doc.Lines ?? []).Select(x => new Snapshot(x.Item, x.Qty, x.MandiPackageName, x.MandiPackageFactor, x.MandiPackageQuantity, x.MandiPackageBaseUnit, x.MandiPackageItemKey)),
            CreditNote doc => (doc.Lines ?? []).Select(x => new Snapshot(x.Item, x.Qty, x.MandiPackageName, x.MandiPackageFactor, x.MandiPackageQuantity, x.MandiPackageBaseUnit, x.MandiPackageItemKey)),
            DebitNote doc => (doc.Lines ?? []).Select(x => new Snapshot(x.Item, x.Qty, x.MandiPackageName, x.MandiPackageFactor, x.MandiPackageQuantity, x.MandiPackageBaseUnit, x.MandiPackageItemKey)),
            _ => Array.Empty<Snapshot>()
        };

        internal static bool FitsTransport(decimal value)
        {
            if (value <= 0m) return false;
            for (var scale = 0; scale <= 12; scale++)
            {
                if (value > 999999999999m) return false;
                if (decimal.Truncate(value) == value) return true;
                value *= 10m;
            }
            return false;
        }

        internal static void Validate(Database database, ApplicationData.Action[] actions)
        {
            foreach (var action in actions.OfType<ApplicationData.CreateOrUpdateAction>())
            {
                var previous = database.SingleOrDefault(action.Object.Key);
                var historical = Lines(previous).GroupBy(x => x).ToDictionary(x => x.Key, x => x.Count());
                foreach (var line in Lines(action.Object))
                {
                    if (line.Name == null && line.Factor == null && line.Units == null && line.BaseUnit == null && line.ItemKey == null) continue;
                    if (!line.Item.HasValue || !Guid.TryParse(line.ItemKey, out var itemKey) || itemKey != line.Item.Value || string.IsNullOrWhiteSpace(line.Name) || string.IsNullOrWhiteSpace(line.BaseUnit) ||
                        line.Factor is null or <= 0m || line.Units is null or <= 0m || line.BaseQty is null or <= 0m)
                        throw new BadRequestException("بيانات التعبئة ناقصة. أعد اختيار الوحدة أو امسح تعريف التعبئة من السطر.");
                    try
                    {
                        if (!FitsTransport(line.Factor.Value) || !FitsTransport(line.Units.Value) || !FitsTransport(line.BaseQty.Value) ||
                            checked(line.Factor.Value * line.Units.Value) != line.BaseQty.Value)
                            throw new BadRequestException("الكمية الأساسية لا تطابق وحدة التعبئة. أعد تطبيق التحويل أو امسح تعريف التعبئة.");
                    }
                    catch (OverflowException) { throw new BadRequestException("كمية التعبئة خارج النطاق المسموح."); }
                    // The old document may retain a historical factor even if the item definition changes.
                    if (historical.TryGetValue(line, out var remaining) && remaining > 0) { historical[line] = remaining - 1; continue; }
                    var item = database.SingleOrDefault<InventoryItem>(line.Item.Value);
                    if (item == null || !string.Equals(item.UnitName?.Trim(), line.BaseUnit, StringComparison.Ordinal) ||
                        !(item.MandiPackagingUnits ?? []).Any(x => x != null && string.Equals(x.MandiUnitName?.Trim(), line.Name, StringComparison.Ordinal) && x.MandiFactor == line.Factor))
                        throw new BadRequestException("تعريف التعبئة تغيّر أو لم يعد موجوداً. أعد اختيار الوحدة الحالية قبل الحفظ.");
                }
            }
        }
    }
}
