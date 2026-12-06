using ManagerServer.Model;
using ManagerServer.Attributes;

namespace ManagerServer.HttpHandlers.Businesses.Business.Settings.MandiMeasurementUnits
{
    [ProtoContract]
    [NamespaceEntry]
    [Title(nameof(ManagerServer.Globalization.Strings.MandiMeasurementUnitsRegister))]
    [NewButton(nameof(ManagerServer.Globalization.Strings.MandiNewMeasurementUnit))]
    internal sealed class MandiMeasurementUnits : PersistentObjectTable<MandiMeasurementUnit>
    {
        [Guid("3b630cea-3d68-4b07-8655-c2f34653f381")]
        public string GetName(MandiMeasurementUnit row) => row.Name;
        [Guid("33ce4abe-3e2e-4215-bcbf-e37f4490b714")]
        public string GetStatus(MandiMeasurementUnit row) => row.Inactive ? ManagerServer.Globalization.Strings.MandiUnitArchived : ManagerServer.Globalization.Strings.MandiUnitActive;
    }
}
