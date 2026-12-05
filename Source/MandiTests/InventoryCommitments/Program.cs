using System.Reflection;
using ManagerServer;
using ManagerServer.Model;
using BusinessObject = ManagerServer.Model.Object;

// Uses the actual Manager document models, precomputed ledger and server guard.
// An isolated in-memory business, not the user's data or an SQLite persistence test.
var guard = typeof(Database).Assembly.GetType("ManagerServer.MandiInventoryGuard", true)!
    .GetMethod("Validate", BindingFlags.Static | BindingFlags.NonPublic)!;
var nativeOrders = typeof(Database).Assembly.GetType("ManagerServer.HttpHandlers.Businesses.Business.SalesOrders.SalesOrders", true)!
    .GetMethod("GetSalesOrderQuantities", BindingFlags.Static | BindingFlags.Public)!;
var item = new InventoryItem { Key = Guid.NewGuid(), ItemName = "Rice", UnitName = "kg" };
var customer = new Customer { Key = Guid.NewGuid(), Name = "Customer A" };
var other = new Customer { Key = Guid.NewGuid(), Name = "Customer B" };
var supplier = new Supplier { Key = Guid.NewGuid(), Name = "Supplier" };
var warehouse = new CustomInventoryLocation { Key = Guid.NewGuid(), Name = "Warehouse A" };
var emptyWarehouse = new CustomInventoryLocation { Key = Guid.NewGuid(), Name = "Warehouse B" };
var day = new DateTime(2026, 12, 4);
InventoryItemStartingBalance Stock(decimal qty) => new() { Key = Guid.NewGuid(), InventoryItem = item.Key,
    HasQtyToOnHand = true, QtyOnHandLines = [new() { InventoryLocation = warehouse.Key, QtyOnHand = qty }] };
SalesOrder Order(params decimal[] quantities) => new() { Key = Guid.NewGuid(), Date = day, Customer = customer.Key,
    Lines = quantities.Select(q => new SalesOrder.Line { Item = item.Key, Qty = q, SalesUnitPrice = 10m }).ToArray() };
SalesInvoice Invoice(decimal qty, Guid? order = null, bool direct = false, Guid? source = null) => new() {
    Key = Guid.NewGuid(), IssueDate = day, Customer = order.HasValue ? customer.Key : other.Key,
    SalesOrder = order, AlsoActsAsDeliveryNote = direct, SalesInventoryLocation = source,
    Lines = [new() { Item = item.Key, Qty = qty, SalesUnitPrice = 10m }] };
DeliveryNote Delivery(decimal qty, Guid? order = null, Guid? source = null) => new() {
    Key = Guid.NewGuid(), DeliveryDate = day, Customer = customer.Key, SalesOrder = order,
    InventoryLocation = source ?? warehouse.Key, Lines = [new() { Item = item.Key, Qty = qty }] };
Database State(params BusinessObject[] docs) {
    var db = new Database();
    var objects = new TypePartitionedDictionary<Guid, BusinessObject>();
    foreach (var row in new BusinessObject[] {item,customer,other,supplier,warehouse,emptyWarehouse}.Concat(docs)) objects.Add(row.Key,row);
    db.SetData(new(),objects,new(),false);
    db.Precompute();
    return db;
}
ApplicationData.Action Save(BusinessObject doc) => new ApplicationData.CreateOrUpdateAction(doc);
void Validate(Database db, params ApplicationData.Action[] actions) {
    try { guard.Invoke(null,new object[]{"test",db,actions}); }
    catch(TargetInvocationException e) when(e.InnerException != null) { throw e.InnerException; }
}
void Pass(Database db,string name,params ApplicationData.Action[] actions) { Validate(db,actions); Console.WriteLine("PASS " + name); }
void Reject(Database db,string name,params ApplicationData.Action[] actions) {
    try { Validate(db,actions); }
    catch(Exception e) when(e.GetType().Name == "BadRequestException") { Console.WriteLine("PASS " + name); return; }
    throw new Exception("Unexpected acceptance: " + name);
}
void Require(bool ok,string name) { if(!ok) throw new Exception(name); Console.WriteLine("PASS " + name); }
Reject(State(),"zero-stock order rejected at authoritative validation",Save(Order(1m)));
var stock = Stock(100m);
var order = Order(30m);
Pass(State(stock),"sales order reserves without consuming physical warehouse", Save(order));
Reject(State(stock),"sales order repeated lines aggregate",Save(Order(60m,41m)));
Reject(State(stock,order),"unrelated order over available",Save(Order(71m)));
Reject(State(stock,order),"unrelated invoice over available",Save(Invoice(71m)));
Pass(State(stock,order),"unrelated invoice at exact free balance",Save(Invoice(70m)));
var wrongLink=Invoice(71m,order.Key);wrongLink.Customer=other.Key;
Reject(State(stock,order),"different customer cannot consume linked reservation",Save(wrongLink));
Reject(State(stock,order),"direct sale from empty warehouse rejected",Save(Invoice(1m,null,true,emptyWarehouse.Key)));
var openInvoice=Invoice(20m);openInvoice.Customer=other.Key;
Reject(State(stock,openInvoice),"unrelated sale cannot consume pending delivery",Save(Invoice(81m)));
Pass(State(stock,openInvoice),"other customer's delivery cannot offset outstanding commitment",Save(Delivery(80m)));
Reject(State(stock,openInvoice),"physical shipment cannot strand another customer's pending delivery",Save(Delivery(81m)));
Reject(State(stock,order),"cannot deliver from empty warehouse",Save(Delivery(1m,null,emptyWarehouse.Key)));
var invoice=Invoice(10m,order.Key);
Pass(State(stock,order),"linked partial invoice converts commitment without double subtraction",Save(invoice));
var delivery=Delivery(10m,order.Key);
Pass(State(stock,order,invoice),"linked partial delivery allowed",Save(delivery));
Pass(State(stock,order,invoice,delivery),"after partial delivery exact free balance remains 70",Save(Order(70m)));
Reject(State(stock,order,invoice,delivery),"after partial delivery 71 exceeds free stock",Save(Order(71m)));
var cancelled=(SalesOrder)order.DeepClone();cancelled.Cancelled=true;
Pass(State(stock,order),"cancel order releases native commitment",Save(cancelled));
Pass(State(stock,cancelled),"cancelled order no longer reserves",Save(Order(100m)));
var cancelledRows=(Array)nativeOrders.Invoke(null,new object[]{State(stock,cancelled),Array.Empty<Guid>(),new[]{item.Key}})!;
Require(cancelledRows.Length==0,"explicit empty active-order filter returns zero rows");
var allRows=(Array)nativeOrders.Invoke(null,new object[]{State(stock,cancelled),null,new[]{item.Key}})!;
Require(allRows.Length==1,"null native order filter permits all orders");
var ten=Stock(10m);
Reject(State(ten),"negative ownership on invoice rejected",Save(Invoice(11m)));
Reject(State(ten,Order(10m)),"historical receipt deletion would strand reservation",new ApplicationData.DeleteAction(ten.Key));
var purchase=new PurchaseOrder {Key=Guid.NewGuid(),Date=day,Supplier=supplier.Key,Lines=[new(){Item=item.Key,Qty=200m,PurchaseUnitPrice=1m}]};
Pass(State(),"purchase order at zero stock allowed",Save(purchase));
var dbCheck=State(stock,order);
var ownedBefore=dbCheck.GetGeneralLedgerTransactions().GetAggregations().GetInventoryItemQtyOwned(item.Key,DateTime.MinValue,DateTime.MaxValue);
Reject(dbCheck,"rejected invoice does not change in-memory ledger",Save(Invoice(101m)));
Require(dbCheck.GetGeneralLedgerTransactions().GetAggregations().GetInventoryItemQtyOwned(item.Key,DateTime.MinValue,DateTime.MaxValue)==ownedBefore,"ownership unchanged by validation");
Console.WriteLine("INVENTORY COMMITMENT GUARD TESTS PASSED (in-memory only; not persistence or concurrent transaction acceptance)");
