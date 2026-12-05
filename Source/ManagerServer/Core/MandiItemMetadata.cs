using System;
using System.Linq;
using System.Collections.Generic;
using ManagerServer.Model;
using ManagerServer.Endpoints;

namespace ManagerServer
{
    internal static class MandiItemMetadata
    {
        internal static void Validate(Database database, ApplicationData.Action[] actions)
        {
            var registered = actions.OfType<ApplicationData.CreateOrUpdateAction>().Select(x => x.Object).OfType<MandiMeasurementUnit>().ToArray();
            if (registered.Length > 0)
            {
                var changed = registered.Select(x => x.Key).ToHashSet();
                var catalogNames = new HashSet<string>(database.OfType<MandiMeasurementUnit>().Where(x => !changed.Contains(x.Key)).Select(x => x.Name?.Trim() ?? ""), StringComparer.OrdinalIgnoreCase);
                foreach (var definition in registered)
                {
                    definition.Name = definition.Name?.Trim();
                    if (string.IsNullOrWhiteSpace(definition.Name) || definition.Name.Length > 80 || !catalogNames.Add(definition.Name))
                        throw new BadRequestException("اسم الوحدة مطلوب ويجب ألا يتكرر في سجل الوحدات.");
                }
            }
            foreach (var item in actions.OfType<ApplicationData.CreateOrUpdateAction>().Select(x => x.Object).OfType<InventoryItem>())
            {
                var existing = database.SingleOrDefault<InventoryItem>(item.Key);
                var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                if (!string.IsNullOrWhiteSpace(item.UnitName)) names.Add(item.UnitName.Trim());
                var units = (item.MandiPackagingUnits ?? Array.Empty<InventoryItem.MandiPackagingUnit>()).Where(x => x != null && (!string.IsNullOrWhiteSpace(x.MandiUnitName) || x.MandiFactor != 0m)).ToArray();
                if (units.Length > 30 || (units.Length > 0 && string.IsNullOrWhiteSpace(item.UnitName)))
                    throw new BadRequestException("حدد الوحدة الأساسية أعلى النموذج أولاً (مثال: كغم). الحد الأقصى 30 وحدة إضافية.");
                if (existing?.MandiPackagingUnits?.Length > 0 &&
                    !string.Equals(existing.UnitName?.Trim(), item.UnitName?.Trim(), StringComparison.Ordinal))
                    throw new BadRequestException("لا يمكن تغيير الوحدة الأساسية لصنف له تعريفات تعبئة. راجع الحركات السابقة أولاً.");
                foreach (var unit in units)
                {
                    unit.MandiUnitName = unit.MandiUnitName?.Trim();
                    if (string.IsNullOrWhiteSpace(unit.MandiUnitName) || unit.MandiUnitName.Trim().Length > 80 || unit.MandiFactor <= 0m || !names.Add(unit.MandiUnitName.Trim()))
                        throw new BadRequestException("لا تكرر الوحدة الأساسية أو اسم وحدة أخرى. أدخل معامل التحويل المباشر إلى الوحدة الأساسية أكبر من صفر.");
                    if (!MandiLinePackaging.FitsTransport(unit.MandiFactor))
                        throw new BadRequestException("معامل التحويل خارج دقة المستندات: 12 رقماً و12 منزلة عشرية كحد أقصى.");
                }
                if (item.MandiPreferredSupplier.HasValue && item.MandiPreferredSupplier != existing?.MandiPreferredSupplier && database.SingleOrDefault<Supplier>(item.MandiPreferredSupplier.Value) == null)
                    throw new BadRequestException("المورد المفضل غير موجود في هذا العمل التجاري.");
                item.MandiPackagingUnits = units;
            }
        }
    }
}
