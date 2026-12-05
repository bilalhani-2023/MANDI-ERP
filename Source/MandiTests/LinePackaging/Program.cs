using System.Reflection;
using ManagerServer;
using ManagerServer.Model;
using BusinessObject = ManagerServer.Model.Object;
var validator=typeof(Database).Assembly.GetType("ManagerServer.MandiLinePackaging",true)!.GetMethod("Validate",BindingFlags.Static|BindingFlags.NonPublic)!;
var rice=new InventoryItem{Key=Guid.NewGuid(),ItemName="Rice",UnitName="kg",MandiPackagingUnits=new[]{new InventoryItem.MandiPackagingUnit{MandiUnitName="bag",MandiFactor=25m}}};
Database State(params BusinessObject[] rows){var db=new Database();var objects=new TypePartitionedDictionary<Guid,BusinessObject>();foreach(var row in rows)objects.Add(row.Key,row);db.SetData(new(),objects,new(),false);return db;}
void Validate(Database db,BusinessObject doc){try{validator.Invoke(null,new object[]{db,new ApplicationData.Action[]{new ApplicationData.CreateOrUpdateAction(doc)}});}catch(TargetInvocationException e) when(e.InnerException!=null){throw e.InnerException;}}
void Require(bool yes,string name){if(!yes)throw new Exception(name);Console.WriteLine("PASS "+name);}
void Reject(Database db,BusinessObject doc,string name){try{Validate(db,doc);}catch(Exception ex) when(ex.GetType().Name=="BadRequestException"){Console.WriteLine("PASS "+name);return;}throw new Exception("Unexpected acceptance: "+name);}
foreach(var type in new[]{typeof(SalesInvoice),typeof(PurchaseInvoice),typeof(SalesOrder),typeof(PurchaseOrder),typeof(DeliveryNote),typeof(GoodsReceipt),typeof(CreditNote),typeof(DebitNote)}){
    var doc=(BusinessObject)Activator.CreateInstance(type)!;doc.Key=Guid.NewGuid();
    var linesProperty=type.GetProperty("Lines")!;var lineType=linesProperty.PropertyType.GetElementType()!;
    object NewLine(decimal qty,decimal factor){var line=Activator.CreateInstance(lineType)!;foreach(var (name,value) in new (string,object)[]{("Item",rice.Key),("Qty",qty),("MandiPackageName","bag"),("MandiPackageFactor",factor),("MandiPackageQuantity",4m),("MandiPackageBaseUnit","kg"),("MandiPackageItemKey",rice.Key.ToString())})lineType.GetProperty(name)!.SetValue(line,value);return line;}
    void SetLines(BusinessObject o,params object[] rows){var arr=Array.CreateInstance(lineType,rows.Length);for(int i=0;i<rows.Length;i++)arr.SetValue(rows[i],i);linesProperty.SetValue(o,arr);}
    SetLines(doc,NewLine(100m,25m));Validate(State(rice),doc);
    var clone=doc.DeepClone();var saved=((Array)linesProperty.GetValue(clone)!).GetValue(0)!;
    Require((decimal?)lineType.GetProperty("Qty")!.GetValue(saved)==100m && (decimal?)lineType.GetProperty("MandiPackageFactor")!.GetValue(saved)==25m && (string)lineType.GetProperty("MandiPackageItemKey")!.GetValue(saved)==rice.Key.ToString(),type.Name+" protobuf snapshot");
    SetLines(doc,NewLine(99m,25m));Reject(State(rice),doc,type.Name+" quantity mismatch");
    SetLines(doc,NewLine(120m,30m));Reject(State(rice),doc,type.Name+" unregistered factor");
    SetLines(doc,NewLine(100m,25m));var old=doc.DeepClone();
    var changed=(InventoryItem)rice.DeepClone();changed.MandiPackagingUnits[0].MandiFactor=30m;
    Validate(State(changed,old),doc);Require(true,type.Name+" unchanged historical factor");
    SetLines(doc,NewLine(100m,25m),NewLine(100m,25m));Reject(State(changed,old),doc,type.Name+" historical snapshot not reusable to add line");
}
Console.WriteLine("LINE PACKAGING TESTS PASSED (metadata only; no financial posting test)");
