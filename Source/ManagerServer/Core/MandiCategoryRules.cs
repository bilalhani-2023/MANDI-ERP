using System;
using System.Collections.Generic;
using System.Linq;
using ManagerServer.Endpoints;
using ManagerServer.Model;

namespace ManagerServer
{
    // Validate the prospective graph under the existing business lock, before persistence.
    // The category identity is metadata only, never a stock or ledger posting.
    internal static class MandiCategoryRules
    {
        internal static void Validate(Database database, ApplicationData.Action[] actions)
        {
            var prototype = ManagerServer.Model.Object.GetGuidByType(typeof(MandiInventoryCategory));
            var categoryChanged = actions.Any(a => (a is ApplicationData.CreateOrUpdateAction c && c.Object is MandiInventoryCategory && a.Key != prototype) || (a is ApplicationData.DeleteAction && database.SingleOrDefault<MandiInventoryCategory>(a.Key) != null));
            var itemChanged = actions.OfType<ApplicationData.CreateOrUpdateAction>().Select(a => a.Object).OfType<InventoryItem>().Where(i => i.MandiCategory != database.SingleOrDefault<InventoryItem>(i.Key)?.MandiCategory).ToArray();
            if (!categoryChanged && itemChanged.Length == 0) return;
            var categories = database.OfType<MandiInventoryCategory>().ToDictionary(x => x.Key);
            var updates = new Dictionary<Guid, MandiInventoryCategory>();
            foreach (var action in actions)
            {
                if (action is ApplicationData.DeleteAction) { categories.Remove(action.Key); updates.Remove(action.Key); }
                else if (action is ApplicationData.CreateOrUpdateAction c && c.Object is MandiInventoryCategory category && action.Key != prototype)
                {
                    // Process normally assigns new keys later; reserve a unique key now so batch graph validation does not collapse new rows.
                    if (category.Key == Guid.Empty) category.Key = Guid.CreateVersion7();
                    category.Name = category.Name?.Trim();
                    if (string.IsNullOrWhiteSpace(category.Name) || category.Name.Length > 100 || category.Name.Contains(" / "))
                        throw new BadRequestException(ManagerServer.Globalization.Strings.MandiCategoryNameInvalid);
                    categories[category.Key] = category;
                    updates[category.Key] = category;
                }
            }
            if (categoryChanged)
            {
                var names = new Dictionary<Guid, HashSet<string>>();
                foreach (var category in categories.Values)
                {
                    var parent = category.Parent ?? Guid.Empty;
                    if (category.Parent.HasValue && !categories.ContainsKey(parent))
                        throw new BadRequestException(ManagerServer.Globalization.Strings.MandiCategoryHasChildren);
                    if (!names.TryGetValue(parent, out var set)) names[parent] = set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    if (!set.Add(category.Name?.Trim() ?? "")) throw new BadRequestException(ManagerServer.Globalization.Strings.MandiCategoryDuplicate);
                }
                // Linear graph traversal with memoized completed paths; no recursion or arbitrary depth limit.
                var done = new HashSet<Guid>();
                foreach (var start in categories.Keys)
                {
                    var path = new HashSet<Guid>();
                    Guid? key = start;
                    while (key.HasValue && !done.Contains(key.Value))
                    {
                        if (!path.Add(key.Value)) throw new BadRequestException(ManagerServer.Globalization.Strings.MandiCategoryCycle);
                        key = categories[key.Value].Parent;
                    }
                    done.UnionWith(path);
                }
                foreach (var update in updates.Values)
                    if (update.Parent.HasValue && update.Parent != database.SingleOrDefault<MandiInventoryCategory>(update.Key)?.Parent && IsArchived(update.Parent.Value, categories))
                        throw new BadRequestException(ManagerServer.Globalization.Strings.MandiArchivedParent);
                // A delete is allowed only when all remaining item references are intact.
                var touched = actions.Select(a => a.Key).ToHashSet();
                foreach (var item in database.OfType<InventoryItem>().Where(i => !touched.Contains(i.Key)))
                    EnsureExists(item, categories);
                foreach (var item in actions.OfType<ApplicationData.CreateOrUpdateAction>().Select(a => a.Object).OfType<InventoryItem>())
                    EnsureExists(item, categories);
            }
            foreach (var item in itemChanged)
            {
                EnsureExists(item, categories);
                if (item.MandiCategory.HasValue && IsArchived(item.MandiCategory.Value, categories))
                    throw new BadRequestException(ManagerServer.Globalization.Strings.MandiArchivedCategory);
            }
        }

        private static void EnsureExists(InventoryItem item, IReadOnlyDictionary<Guid, MandiInventoryCategory> categories)
        {
            if (item.MandiCategory.HasValue && !categories.ContainsKey(item.MandiCategory.Value))
                throw new BadRequestException(ManagerServer.Globalization.Strings.MandiCategoryInUse);
        }

        internal static bool IsArchived(Guid key, IReadOnlyDictionary<Guid, MandiInventoryCategory> categories)
        {
            var seen = new HashSet<Guid>();
            Guid? current = key;
            while (current.HasValue)
            {
                if (!seen.Add(current.Value) || !categories.TryGetValue(current.Value, out var category) || category.Inactive) return true;
                current = category.Parent;
            }
            return false;
        }

        internal static string Path(Guid key, IReadOnlyDictionary<Guid, MandiInventoryCategory> categories)
        {
            var seen = new HashSet<Guid>();
            var names = new List<string>();
            Guid? current = key;
            while (current.HasValue)
            {
                if (!seen.Add(current.Value) || !categories.TryGetValue(current.Value, out var category)) return ManagerServer.Globalization.Strings.MandiCategoryInvalid;
                names.Add(category.Name ?? "—");
                current = category.Parent;
            }
            names.Reverse();
            return string.Join(" / ", names);
        }
    }
}
