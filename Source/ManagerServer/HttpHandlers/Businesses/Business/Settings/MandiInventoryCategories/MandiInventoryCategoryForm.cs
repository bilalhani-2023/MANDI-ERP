using ManagerServer.Model;
using ManagerServer.Attributes;

namespace ManagerServer.HttpHandlers.Businesses.Business.Settings.MandiInventoryCategories
{
    [ProtoContract]
    [Title("تصنيف مخزون", "تحرير")]
    internal sealed class MandiInventoryCategoryForm : NakedVueForm<MandiInventoryCategory> { }
}
