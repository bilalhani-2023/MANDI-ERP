using ManagerServer.Model;
using ManagerServer.Attributes;

namespace ManagerServer.HttpHandlers.Businesses.Business.Settings.MandiMeasurementUnits
{
    [ProtoContract]
    [Title("وحدة القياس", "تحرير")]
    internal sealed class MandiMeasurementUnitForm : NakedVueForm<MandiMeasurementUnit> { }
}
