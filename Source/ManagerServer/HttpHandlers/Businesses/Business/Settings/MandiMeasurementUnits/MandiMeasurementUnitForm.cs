using ManagerServer.Model;
using ManagerServer.Attributes;

namespace ManagerServer.HttpHandlers.Businesses.Business.Settings.MandiMeasurementUnits
{
    [ProtoContract]
    [Title(nameof(ManagerServer.Globalization.Strings.MandiMeasurementUnit), nameof(ManagerServer.Globalization.Strings.MandiEdit))]
    internal sealed class MandiMeasurementUnitForm : NakedVueForm<MandiMeasurementUnit> { }
}
