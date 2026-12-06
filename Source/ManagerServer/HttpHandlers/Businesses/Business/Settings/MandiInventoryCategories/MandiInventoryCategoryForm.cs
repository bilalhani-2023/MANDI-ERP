using ManagerServer.Model;
using ManagerServer.Attributes;

namespace ManagerServer.HttpHandlers.Businesses.Business.Settings.MandiInventoryCategories
{
    [ProtoContract]
    [Title(nameof(ManagerServer.Globalization.Strings.MandiInventoryCategoryForm), nameof(ManagerServer.Globalization.Strings.MandiEdit))]
    internal sealed class MandiInventoryCategoryForm : NakedVueForm<MandiInventoryCategory> { }
}
