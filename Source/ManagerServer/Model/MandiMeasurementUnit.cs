using ManagerServer.Model.Attributes;
using ProtoBuf;
using ManagerServer.Attributes;

namespace ManagerServer.Model
{
    [ProtoContract]
    [Guid("d808c074-fda2-4e90-b383-e95287e5b625")]
    public sealed class MandiMeasurementUnit : NamedObject
    {
        [ProtoMember(1), Label(nameof(ManagerServer.Globalization.Strings.MandiUnitName))] public string Name { get; set; }
        [ProtoMember(2), Label(nameof(ManagerServer.Globalization.Strings.MandiUnitInactive))] public bool Inactive { get; set; }
        public override string GetName() => Name;
        public override bool IsInactive() => Inactive;
    }
}
