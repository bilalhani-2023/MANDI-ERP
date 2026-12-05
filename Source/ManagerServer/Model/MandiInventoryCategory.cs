using System;
using ProtoBuf;
using ManagerServer.Model.Attributes;

namespace ManagerServer.Model
{
    [ProtoContract]
    [Guid("f6f99d1e-eec0-4abb-8b11-5d80249a846e")]
    public sealed class MandiInventoryCategory : NamedObject
    {
        [ProtoMember(1), Label("اسم التصنيف")] public string Name { get; set; }
        [ProtoMember(2), Label("التصنيف الأعلى"), Autocomplete(typeof(MandiInventoryCategory))] public Guid? Parent { get; set; }
        [ProtoMember(3), Label("غير نشط")] public bool Inactive { get; set; }
        [ProtoMember(4), Label("الوصف"), Textarea] public string Description { get; set; }
        public override string GetName() => Name;
        public override bool IsInactive() => Inactive;
        public override bool OnAutocomplete(Object filter) => !Inactive;
    }
}
