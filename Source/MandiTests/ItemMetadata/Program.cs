using System.Reflection;
using ManagerServer;
using ManagerServer.Model;
using BusinessObject = ManagerServer.Model.Object;

var validator = typeof(Database).Assembly.GetType("ManagerServer.MandiItemMetadata", true)!
    .GetMethod("Validate", BindingFlags.Static | BindingFlags.NonPublic)!;
var supplier = new Supplier { Key = Guid.NewGuid() };
Database State(params BusinessObject[] rows) {
    var db = new Database();
    var objects = new TypePartitionedDictionary<Guid, BusinessObject>();
    foreach (var row in rows) objects.Add(row.Key, row);
    db.SetData(new(), objects, new(), false);
    return db;
}
InventoryItem New() => new() { Key = Guid.NewGuid(), ItemName = "Rice", UnitName = "kg", MandiPreferredSupplier = supplier.Key };
InventoryItem.MandiPackagingUnit Pack(string name, decimal factor) => new() { MandiUnitName = name, MandiFactor = factor };
void Validate(Database db, BusinessObject item) {
    try { validator.Invoke(null, new object[]{db, new ApplicationData.Action[]{new ApplicationData.CreateOrUpdateAction(item)}}); }
    catch(TargetInvocationException e) when(e.InnerException != null) { throw e.InnerException; }
}
void Require(bool value, string name) { if (!value) throw new Exception(name); Console.WriteLine("PASS " + name); }
void Reject(Database db, BusinessObject item, string name) {
    try { Validate(db,item); } catch(Exception ex) when(ex.GetType().Name == "BadRequestException") { Console.WriteLine("PASS " + name); return; }
    throw new Exception("Unexpected acceptance: " + name);
}
var item = New(); item.MandiPackagingUnits = new[]{Pack("bag",30m),Pack("ton",1000m),Pack("g",0.001m),Pack(null,0m)};
Validate(State(supplier),item);
Require(item.MandiPackagingUnits.Length == 3,"blank row removed");
var clone = (InventoryItem)item.DeepClone();
Require(clone.MandiPreferredSupplier == supplier.Key && clone.MandiPackagingUnits[0].MandiFactor == 30m && clone.MandiPackagingUnits[2].MandiFactor == 0.001m,"protobuf clone preserves new fields");
var old = new InventoryItem { Key = Guid.NewGuid(), ItemName = "Existing" };
Require(((InventoryItem)old.DeepClone()).MandiPreferredSupplier == null,"old item clone still works");
var bad = New(); bad.MandiPackagingUnits = new[]{Pack("bag",0m)}; Reject(State(supplier),bad,"zero factor");
bad = New(); bad.MandiPackagingUnits = new[]{Pack("bag",-1m)}; Reject(State(supplier),bad,"negative factor");
bad = New(); bad.MandiPackagingUnits = new[]{Pack("bag",30m),Pack(" BAG ",20m)}; Reject(State(supplier),bad,"duplicate unit");
bad = New(); bad.MandiPackagingUnits = new[]{Pack("kg",1m)}; Reject(State(supplier),bad,"duplicate base unit");
bad = New(); bad.UnitName = null; bad.MandiPackagingUnits = new[]{Pack("bag",30m)}; Reject(State(supplier),bad,"missing base unit");
bad = New(); bad.MandiPreferredSupplier = Guid.NewGuid(); Reject(State(supplier),bad,"unknown supplier");
bad = (InventoryItem)item.DeepClone(); bad.UnitName = "g"; Reject(State(supplier,item),bad,"base unit change with packaging definitions");
var definition = new MandiMeasurementUnit { Key = Guid.NewGuid(), Name = " كيس " };
Validate(State(),definition);
Require(definition.Name == "كيس" && ((MandiMeasurementUnit)definition.DeepClone()).Name == "كيس", "unit registry name normalized and protobuf clone");
Reject(State(definition), new MandiMeasurementUnit { Key = Guid.NewGuid(), Name = "كيس" }, "duplicate registry name");
Reject(State(), new MandiMeasurementUnit { Key = Guid.NewGuid(), Name = " " }, "blank registry name");
bad = New(); bad.MandiPackagingUnits = new[]{Pack("bag",1000000000000m)}; Reject(State(supplier),bad,"factor exceeds transport precision");
Console.WriteLine("ITEM METADATA TESTS PASSED");

// OMEGA CAT01: execute the actual server validator, not a duplicate implementation.
var categoryValidator = typeof(Database).Assembly.GetType("ManagerServer.MandiCategoryRules", true)!
    .GetMethod("Validate", BindingFlags.Static | BindingFlags.NonPublic)!;
MandiInventoryCategory Cat(string name, Guid? parent = null) => new() { Key = Guid.NewGuid(), Name = name, Parent = parent };
ApplicationData.Action Up(BusinessObject obj) => new ApplicationData.CreateOrUpdateAction(obj);
void ValidateCategories(Database db, params ApplicationData.Action[] actions) {
    try { categoryValidator.Invoke(null, new object[]{db, actions}); }
    catch(TargetInvocationException e) when(e.InnerException != null) { throw e.InnerException; }
}
void RejectCategories(Database db, string name, params ApplicationData.Action[] actions) {
    try { ValidateCategories(db, actions); } catch(Exception ex) when(ex.GetType().Name == "BadRequestException") { Console.WriteLine("PASS " + name); return; }
    throw new Exception("Unexpected acceptance: " + name);
}
var root = Cat("مواد غذائية"); var child = Cat("أرز",root.Key); var other = Cat("مواد أخرى");
ValidateCategories(State(), Up(root), Up(child), Up(other));
Require(((MandiInventoryCategory)child.DeepClone()).Parent == root.Key, "native category protobuf round trip");
var assigned = New(); assigned.MandiCategory = child.Key;
ValidateCategories(State(root,child,other), Up(assigned));
Require(((InventoryItem)assigned.DeepClone()).MandiCategory == child.Key,"item category identity preserved");
RejectCategories(State(root,child,other),"duplicate sibling names", Up(Cat(" أرز ", root.Key)));
ValidateCategories(State(root,child,other),Up(Cat("أرز",other.Key)));
RejectCategories(State(root,child),"missing parent",Up(Cat("مفقود",Guid.NewGuid())));
var cycle = (MandiInventoryCategory)root.DeepClone(); cycle.Parent = child.Key;
RejectCategories(State(root,child),"cycle across two nodes",Up(cycle));
var self = Cat("ذاتي"); self.Parent = self.Key;
RejectCategories(State(),"self parent",Up(self));
RejectCategories(State(root,child),"delete parent with child",new ApplicationData.DeleteAction(root.Key));
RejectCategories(State(root,child,assigned),"delete assigned category",new ApplicationData.DeleteAction(child.Key));
var reassigned = (InventoryItem)assigned.DeepClone(); reassigned.MandiCategory = root.Key;
ValidateCategories(State(root,child,assigned),Up(reassigned),new ApplicationData.DeleteAction(child.Key));
var archived = (MandiInventoryCategory)root.DeepClone(); archived.Inactive = true;
ValidateCategories(State(root,child,assigned),Up(archived));
RejectCategories(State(archived,child),"new assignment under archived ancestor",Up(assigned));
RejectCategories(State(archived,child),"new child under archived ancestor",Up(Cat("جديد",child.Key)));
var empty1 = new MandiInventoryCategory { Name = "new1" }; var empty2 = new MandiInventoryCategory { Name = "new2" };
ValidateCategories(State(),Up(empty1),Up(empty2));
Require(empty1.Key != Guid.Empty && empty2.Key != Guid.Empty && empty1.Key != empty2.Key,"batch creates have distinct identities");
Console.WriteLine("OMEGA CATEGORY TESTS PASSED");

// UI-01/02: real native registration and authorized count, synthetic databases only.
var iconsType=typeof(Database).Assembly.GetType("ManagerServer.Icons",true)!;
var icon=iconsType.GetMethod("GetIcon",BindingFlags.Static|BindingFlags.Public)!;
Require((string)icon.Invoke(null,new object[]{"MandiMeasurementUnits"})! == "fa-ruler-combined","UI-01 native measurement unit icon");
Require((string)icon.Invoke(null,new object[]{"MandiInventoryCategories"})! == "fa-layer-group","UI-04 native category icon");
var countMethod=typeof(Database).Assembly.GetType("ManagerServer.Helpers.TabsExtensions",true)!.GetMethod("GetAuthorizedMeasurementUnitCount",BindingFlags.Static|BindingFlags.NonPublic)!;
var permissions=new UserPermissions {
 Namespaces=new(){{"Settings",true},{"Settings.MandiMeasurementUnits",true}},
 Namespaces2=new(){{"Settings.MandiMeasurementUnits",PermittedActions.View}}
};
var denied=new UserPermissions { Namespaces=new(){{"Settings",true},{"Settings.MandiMeasurementUnits",false}},Namespaces2=new(){{"Settings.MandiMeasurementUnits",PermittedActions.View}} };
int? CountUnits(Database db,UserPermissions user)=>(int?)countMethod.Invoke(null,new object[]{db,user});
Require(CountUnits(State(),permissions)==0,"UI-02 empty authorized count zero");
Require(CountUnits(State(definition),permissions)==1,"UI-02 one authorized unit");
var secondUnit=new MandiMeasurementUnit{Key=Guid.NewGuid(),Name="box"};
Require(CountUnits(State(definition,secondUnit),permissions)==2,"UI-02 fresh count after state change");
Require(CountUnits(State(definition),denied)==null,"UI-02 denied count not exposed");
Require(CountUnits(State(),permissions)==0,"UI-02 independent business state");
ManagerServer.Globalization.Languages.SetLanguage("en");
Require(ManagerServer.Globalization.Strings.MandiMeasurementUnits=="Measurement Units","UI-04 English registry label");
ManagerServer.Globalization.Languages.SetLanguage("ar");
Require(ManagerServer.Globalization.Strings.MandiMeasurementUnits=="وحدات القياس","UI-04 Arabic registry label");

 // GF-111 / UI-04: change the actual native language and verify resources, attributes and validation.
var unitLabel=typeof(MandiMeasurementUnit).GetProperty("Name")!.GetCustomAttributes(false).Single(x=>x.GetType().Name=="LabelAttribute");
var categoryLabel=typeof(MandiInventoryCategory).GetProperty("Parent")!.GetCustomAttributes(false).Single(x=>x.GetType().Name=="LabelAttribute");
foreach(var language in new[]{"en","ar","en"}) {
    ManagerServer.Globalization.Languages.SetLanguage(language);
    var ar=language=="ar";
    Require(ManagerServer.Globalization.Strings.MandiMeasurementUnitsRegister==(ar?"سجل وحدات القياس":"Measurement Units Register"),"GF-111 native registry title "+language);
    Require(unitLabel.ToString()==(ar?"اسم الوحدة":"Unit name"),"GF-111 unit field attribute "+language);
    Require(categoryLabel.ToString()==(ar?"التصنيف الأعلى":"Parent category"),"GF-111 category field attribute "+language);
    Require(ManagerServer.Globalization.Strings.MandiBrowserResources()["MandiPackagingUnit"]==(ar?"وحدة التعبئة":"Packaging unit"),"GF-111 browser resource "+language);
    Require(ManagerServer.Globalization.Languages.IsRightToLeft()==ar,"GF-111 native direction "+language);
    var rejected=false;
    try { Validate(State(),new MandiMeasurementUnit{Key=Guid.NewGuid(),Name=" "}); }
    catch(Exception ex) when(ex.GetType().Name=="BadRequestException") {
        rejected=true;
        Require(ex.Message==ManagerServer.Globalization.Strings.MandiUnitUnique,"GF-111 localized server validation "+language);
    }
    Require(rejected,"GF-111 mandatory validation still rejects "+language);
    var unchanged=new InventoryItem{Key=Guid.NewGuid(),ItemName="رز Basmati",UnitName="كغم",ItemCode="ITEM-01"};
    Require(unchanged.ItemName=="رز Basmati"&&unchanged.UnitName=="كغم"&&unchanged.ItemCode=="ITEM-01","GF-111 user business data unchanged "+language);
    var msg=string.Format(ManagerServer.Globalization.Strings.MandiNegativeStockMessage,"ITEM-01","WH-01","OWN",new DateTime(2026,12,6),10m,-1m,1m);
    Require(msg.Contains("ITEM-01")&&msg.Contains("WH-01")&&msg.Contains("2026-12-06"),"GF-111 shortage message arguments preserved "+language);
}
