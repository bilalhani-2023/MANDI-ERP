using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using ManagerServer.Endpoints;
using ManagerServer.Model;
using ManagerServer.Orm;

namespace ManagerServer
{
    // The reference registry lives in the same SQLite business file and commits
    // atomically with the order. It is intentionally not removed by undo/delete.
    internal static class MandiProductionNumber
    {
        [Table("MandiProductionReferences", WithoutRowId = true)]
        public sealed class Reservation
        {
            [PrimaryKey] public string Key { get; set; }
            public Guid Owner { get; set; }
        }

        private const string SeedKey = "meta:seed-v1";
        private static string ReferenceKey(string reference) => "ref:" + reference.Trim().ToUpperInvariant();
        private static readonly Guid Prototype = Model.Object.GetGuidByType(typeof(ProductionOrder));

        internal static bool AffectsProduction(Database business, ApplicationData.Action[] actions) =>
            actions.Any(a => (a is ApplicationData.CreateOrUpdateAction update && update.Object is ProductionOrder && update.Key != Prototype)
                || (a.Key != Prototype && business.SingleOrDefault(a.Key) is ProductionOrder));

        internal static void Prepare(Database business, SQLiteConnection db, SQLiteTransaction tx,
            ApplicationData.Action[] actions, bool restoring = false)
        {
            if (!AffectsProduction(business, actions)) return;
            tx.CreateTable<Reservation>();
            var reserved = db.Table<Reservation>().ToArray().ToDictionary(r => r.Key, r => r.Owner, StringComparer.Ordinal);
            var existing = business.UnorderedOfType<ProductionOrder>().Where(o => o.Key != Prototype).ToDictionary(o => o.Key);
            var touched = new HashSet<string>(StringComparer.Ordinal);

            // Conflicting legacy references are reserved permanently but left unchanged.
            void Observe(string reference, Guid owner)
            {
                if (string.IsNullOrWhiteSpace(reference) || owner == Guid.Empty || owner == Prototype) return;
                var key = ReferenceKey(reference);
                if (!reserved.TryGetValue(key, out var previous)) { reserved.Add(key, owner); touched.Add(key); }
                else if (previous != owner && previous != Guid.Empty) { reserved[key] = Guid.Empty; touched.Add(key); }
            }

            if (!reserved.ContainsKey(SeedKey))
            {
                // Indexed historical types; undo can later erase Changes, so seed
                // before the first production write/undo and retain registry rows.
                var productionType = Prototype;
                foreach (var change in db.Table<ApplicationData.Change>().Where(c => c.ContentTypeBefore == productionType))
                    if (change.ContentBefore != null && Serialization.Deserialize(Prototype, change.ContentBefore) is ProductionOrder old)
                        Observe(old.Reference, change.Object);
                foreach (var change in db.Table<ApplicationData.Change>().Where(c => c.ContentTypeAfter == productionType))
                    if (change.ContentAfter != null && Serialization.Deserialize(Prototype, change.ContentAfter) is ProductionOrder next)
                        Observe(next.Reference, change.Object);
                reserved.Add(SeedKey, Guid.Empty);
                touched.Add(SeedKey);
            }
            foreach (var old in existing.Values) Observe(old.Reference, old.Key);

            var orders = actions.OfType<ApplicationData.CreateOrUpdateAction>().Select(a => a.Object)
                .OfType<ProductionOrder>().Where(o => o.Key != Prototype).ToArray();
            if (orders.Where(o => o.Key != Guid.Empty).GroupBy(o => o.Key).Any(g => g.Count() > 1))
                throw new BadRequestException(ManagerServer.Globalization.Strings.MandiDuplicateProduction);
            var automatic = new List<ProductionOrder>();
            foreach (var order in orders)
            {
                if (order.Key == Guid.Empty) order.Key = Guid.CreateVersion7();
                existing.TryGetValue(order.Key, out var old);
                var reference = order.Reference?.Trim();
                if (!restoring && (order.AutomaticReference || string.IsNullOrWhiteSpace(reference)))
                {
                    if (!string.IsNullOrWhiteSpace(old?.Reference))
                    {
                        order.Reference = old.Reference;
                        order.AutomaticReference = false;
                        continue;
                    }
                    automatic.Add(order);
                    continue;
                }
                if (string.IsNullOrWhiteSpace(reference)) continue; // preserve legacy restore
                if (string.Equals(reference, old?.Reference?.Trim(), StringComparison.OrdinalIgnoreCase)) continue;
                var key = ReferenceKey(reference);
                if (reserved.TryGetValue(key, out var owner) && owner != order.Key)
                    throw new BadRequestException(ManagerServer.Globalization.Strings.MandiProductionReferenceUsed + reference);
                if (orders.Any(other => !object.ReferenceEquals(other, order) && other.Key != order.Key &&
                    !other.AutomaticReference && string.Equals(other.Reference?.Trim(), reference, StringComparison.OrdinalIgnoreCase)))
                    throw new BadRequestException(ManagerServer.Globalization.Strings.MandiProductionReferenceDuplicate + reference);
                reserved[key] = order.Key;
                touched.Add(key);
            }
            // Reserve explicit numbers first, then allocate automatic numbers.
            foreach (var order in automatic)
            {
                order.Reference = Next(order.Date, reserved.Keys.Where(k => k.StartsWith("ref:", StringComparison.Ordinal)).Select(k => k.Substring(4)));
                order.AutomaticReference = false;
                var key = ReferenceKey(order.Reference);
                reserved.Add(key, order.Key);
                touched.Add(key);
            }
            foreach (var key in touched) tx.InsertOrReplace(new Reservation { Key = key, Owner = reserved[key] });
        }

        internal static string Next(DateTime date, IEnumerable<string> references)
        {
            var prefix = "PRD-" + date.Year.ToString("D4", CultureInfo.InvariantCulture) + "-";
            long max = 0;
            foreach (var reference in references)
            {
                if (reference == null || !reference.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) continue;
                if (long.TryParse(reference.AsSpan(prefix.Length), NumberStyles.None, CultureInfo.InvariantCulture, out var n))
                    max = Math.Max(max, n);
            }
            if (max == long.MaxValue) throw new BadRequestException(ManagerServer.Globalization.Strings.MandiProductionReferenceLimit);
            return prefix + (max + 1).ToString("D6", CultureInfo.InvariantCulture);
        }
    }
}
