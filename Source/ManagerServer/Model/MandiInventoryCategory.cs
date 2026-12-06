using System;
using ProtoBuf;
using ManagerServer.Model.Attributes;

namespace ManagerServer.Model
{
    [ProtoContract]
    [Guid("f6f99d1e-eec0-4abb-8b11-5d80249a846e")]
    public sealed class MandiInventoryCategory : NamedObject
    {
        [ProtoMember(1), Label(nameof(ManagerServer.Globalization.Strings.MandiCategoryName))] public string Name { get; set; }
        [ProtoMember(2), Label(nameof(ManagerServer.Globalization.Strings.MandiParentCategory)), Autocomplete(typeof(MandiInventoryCategory))] public Guid? Parent { get; set; }
        [ProtoMember(3), Label(nameof(ManagerServer.Globalization.Strings.MandiCategoryInactive))] public bool Inactive { get; set; }
        [ProtoMember(4), Label(nameof(ManagerServer.Globalization.Strings.MandiDescription)), Textarea] public string Description { get; set; }
        public override string GetName() => Name;
        public override bool IsInactive() => Inactive;
        public override bool OnAutocomplete(Object filter) => !Inactive;
    }
}
