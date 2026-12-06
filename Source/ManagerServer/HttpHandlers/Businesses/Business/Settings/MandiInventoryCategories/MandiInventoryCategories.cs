using ManagerServer.Model;
using ManagerServer.Attributes;
using System.Linq;
using System.Collections.Generic;

namespace ManagerServer.HttpHandlers.Businesses.Business.Settings.MandiInventoryCategories
{
    [ProtoContract]
    [NamespaceEntry]
    [Title(nameof(ManagerServer.Globalization.Strings.MandiInventoryCategories))]
    [NewButton(nameof(ManagerServer.Globalization.Strings.MandiNewInventoryCategory))]
    internal sealed class MandiInventoryCategories : PersistentObjectTable<MandiInventoryCategory>
    {
        private Dictionary<Guid, MandiInventoryCategory> categoryIndex;

        [Guid("e1ee2eae-a3f0-4c2f-a0af-074e54615b69")]
        public string GetName(MandiInventoryCategory row) => row.Name;
        [Guid("a64276e5-60a3-4798-8d0a-2397cf97d34c")]
        public string GetPath(MandiInventoryCategory row) => MandiCategoryRules.Path(row.Key, (categoryIndex ??= ApplicationData.Businesses.Get(Business).OfType<MandiInventoryCategory>().ToDictionary(x => x.Key)));
        [Guid("cc80368b-7c17-4909-bf9c-529f88a15772")]
        public string GetStatus(MandiInventoryCategory row) => row.Inactive ? ManagerServer.Globalization.Strings.MandiArchived : ManagerServer.Globalization.Strings.MandiActive;
    }
}
