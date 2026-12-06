using Microsoft.Extensions.DependencyInjection;
using Microsoft.AspNetCore.Http;
using ManagerServer.Authentication;
using System.Reflection;
using System.Security.Cryptography;
using ManagerServer;
using ManagerServer.Model;
using ManagerServer.Orm;
using ManagerServer.Query.GeneralLedger;
using BusinessObject = ManagerServer.Model.Object;

// Private test executable child: crashes only disposable test databases at native SQLite transaction boundaries.
if(args.Length>0 && args[0]=="--arch002-crash-child") {
    if(args.Length!=4) throw new ArgumentException("crash fixture arguments");
    var scratch=Path.GetFullPath(args[1]);
    if(!Path.GetFileName(scratch).StartsWith("mandi-core-persistence-",StringComparison.Ordinal) ||
        !File.Exists(Path.Combine(scratch,".arch002-synthetic-crash"))) throw new InvalidOperationException("synthetic crash fixture required");
    var phase=args[2];
    if(phase is not ("before" or "commit" or "after")) throw new ArgumentException("crash phase");
    var key=Guid.Parse(args[3]);
    using var source=new SQLiteConnection(Path.Combine(scratch,"crash-expected.sqlite"));
    var row=source.Get<ApplicationData.Object>(key);
    var audit=source.Table<ApplicationData.Change>().ToArray().Where(x=>x.Object==key).ToArray();
    if(audit.Length!=1) throw new Exception("expected one native sale audit record");
    using var target=new SQLiteConnection(Path.Combine(scratch,"Businesses","crash-"+phase+".manager"));
    target.BusyTimeout=TimeSpan.FromSeconds(30);
    using var tx=target.BeginTransaction();
    if(phase=="before"){Console.WriteLine("BEFORE");Console.Out.Flush();Thread.Sleep(Timeout.Infinite);}
    tx.Insert(row);foreach(var change in audit)tx.Insert(change);
    if(phase=="commit"){
        target.Trace=true;
        target.Tracer=sql=>{if(sql=="COMMIT"){Console.WriteLine("COMMIT-ENTER");Console.Out.Flush();}};
    }
    tx.Commit();
    Console.WriteLine("COMMITTED");Console.Out.Flush();
    Thread.Sleep(Timeout.Infinite);
    return;
}

// Integration tests of the real Businesses.Process + Undo + SQLite persistence path.
// No existing .manager file, production server, or HTTP endpoint is used.
// All fixtures are created under a uniquely named temporary directory.
var root = Path.Combine(Path.GetTempPath(), "mandi-core-persistence-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(root);
var day = new DateTime(2026, 12, 4);
var priorInstance = ApplicationData.Instance;
var businessType = typeof(ApplicationData).Assembly.GetType("ManagerServer.Businesses", true)!;
const BindingFlags instance = BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public;
var process = businessType.GetMethod("Process", instance, null,
    [typeof(string), typeof(ApplicationData.Action[]), typeof(string)], null)!;
var create = businessType.GetMethod("CreateAsync", instance)!;
var get = businessType.GetMethod("Get", instance)!;
var undo = businessType.GetMethod("Undo", instance)!;
var field = typeof(ApplicationData).GetField("Businesses", instance)!;
var setInstance = typeof(ApplicationData).GetProperty("Instance")!.GetSetMethod(true)!;
object businesses = null!;
var passed = 0;
void Reopen() {
    var app = new ApplicationData(new ManagerServer.FileSystem(root), null);
    setInstance.Invoke(null, [app]);
    businesses = field.GetValue(app)!;
}
object? Call(MethodInfo method, params object[] args) {
    try { return method.Invoke(businesses, args); }
    catch(TargetInvocationException ex) when(ex.InnerException != null) { System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(ex.InnerException).Throw(); throw; }
}
Database Db(string id) {
    var db = (Database)Call(get,id)!;
    if(db.Status != Database.DatabaseStatus.Ready) throw new Exception("Business not ready: " + db.Status);
    return db;
}
void Save(string id, params BusinessObject[] docs) => Apply(id, docs.Select(x => (ApplicationData.Action)new ApplicationData.CreateOrUpdateAction(x)).ToArray());
void Apply(string id, params ApplicationData.Action[] actions) => Call(process,id,actions,"core-test");
void Check(bool ok, string label) { if(!ok) throw new Exception(label); }
void Pass(string label) { passed++; Console.WriteLine("PASS " + label); }
void Eq(decimal actual, decimal expected, string label) => Check(actual == expected, $"{label}: expected {expected}; actual {actual}");
string Fingerprint(string id) {
    using var sql = new SQLiteConnection(Path.Combine(root,"Businesses",id+".manager"));
    // Logical persisted contents, not SQLite file header / page allocation artefacts.
    var rows = sql.Table<ApplicationData.Object>().ToArray().OrderBy(x=>x.Key)
        .Select(x=>$"{x.Key}|{x.ContentType}|{x.Timestamp}|{Convert.ToHexString(SHA256.HashData(x.Content ?? []))}");
    var audit = sql.Table<ApplicationData.Change>().ToArray().OrderBy(x=>x.Key)
        .Select(x=>$"{x.Key}|{x.Commit}|{x.Object}|{x.Timestamp}|{x.ContentTypeBefore}|{x.ContentTypeAfter}|{Convert.ToHexString(SHA256.HashData(x.ContentBefore ?? []))}|{Convert.ToHexString(SHA256.HashData(x.ContentAfter ?? []))}");
    return string.Join("\n",rows.Concat(audit));
}
GeneralLedgerTransaction[] Lines(string id) => Db(id).GetGeneralLedgerTransactions().GetAll().Values.SelectMany(x=>x.GetLines()).ToArray();
decimal Owned(string id, InventoryItem item) => Db(id).GetGeneralLedgerTransactions().GetAggregations().GetInventoryItemQtyOwned(item.Key,DateTime.MinValue,DateTime.MaxValue);
decimal Physical(string id, InventoryItem item, CustomInventoryLocation loc) => Lines(id).Where(x=>x.InventoryItem?.Key==item.Key && x.InventoryLocation?.Key==loc.Key && x.GeneralLedgerAccount.IsInventoryOnHand && (x.Transaction.IsGeneralLedgerTransaction() || x.Transaction is GoodsReceipt || x.Transaction is DeliveryNote || x.Transaction is InventoryTransfer)).Sum(x=>x.QtyOnHand);
decimal Value(string id, InventoryItem item) => Db(id).GetGeneralLedgerTransactions().GetAggregations().GetInventoryItemAmount(item.Key,DateTime.MinValue,DateTime.MaxValue);
void Balanced(string id) => Eq(new GeneralLedger(id).GetTransactions().Sum(x=>x.BaseAmount),0m,"GL debits/credits");
string LedgerFingerprint(string id) => string.Join("\n",new GeneralLedger(id).GetTransactions().Select(x=>$"{x.Transaction.Key}|{x.GeneralLedgerAccount.Key}|{x.InventoryItem?.Key}|{x.Date.Ticks}|{x.Qty}|{x.BaseAmount}").Order());
void Reject(string id, string label, params ApplicationData.Action[] actions) {
    var disk=Fingerprint(id); var ledger=LedgerFingerprint(id);
    try { Apply(id,actions); }
    catch(Exception ex) when(ex.GetType().Name=="BadRequestException") {
        Check(Fingerprint(id)==disk,label+": persisted state changed after rejection");
        Check(LedgerFingerprint(id)==ledger,label+": ledger changed after rejection");
        Pass(label); return;
    }
    throw new Exception("Unexpected acceptance: "+label);
}
ApplicationData.Action Put(BusinessObject o) => new ApplicationData.CreateOrUpdateAction(o);
var item = new InventoryItem { Key=Guid.NewGuid(), ItemName="Core item", UnitName="piece", ValuationMethod=ManagerServer.Model.Enums.InventoryValuationMethod.Manual,
    MandiPackagingUnits=[new InventoryItem.MandiPackagingUnit { MandiUnitName="carton", MandiFactor=100m }] };
var finished = new InventoryItem { Key=Guid.NewGuid(), ItemName="Finished item", UnitName="piece" };
var customer = new Customer { Key=Guid.NewGuid(), Name="Customer A" };
var other = new Customer { Key=Guid.NewGuid(), Name="Customer B" };
var supplier = new Supplier { Key=Guid.NewGuid(), Name="Supplier" };
var a = new CustomInventoryLocation { Key=Guid.NewGuid(), Name="A" };
var b = new CustomInventoryLocation { Key=Guid.NewGuid(), Name="B" };
string Fixture(string id) {
    ((Task)Call(create,id)!).GetAwaiter().GetResult(); Db(id);
    // New object instances per independent database, using the same stable IDs.
    Save(id,item.DeepClone(),finished.DeepClone(),customer.DeepClone(),other.DeepClone(),supplier.DeepClone(),a.DeepClone(),b.DeepClone());
    return id;
}
PurchaseInvoice Purchase(decimal qty, CustomInventoryLocation loc, DateTime? date=null) => new() {
    Key=Guid.NewGuid(), IssueDate=date??day, Supplier=supplier.Key, AlsoActsAsGoodsReceipt=true, PurchaseInventoryLocation=loc.Key,
    Lines=[new(){Item=item.Key,Qty=qty,PurchaseUnitPrice=2m}]
};
SalesInvoice Sale(decimal qty, CustomInventoryLocation loc, Guid? buyer=null, bool direct=true, Guid? order=null, DateTime? date=null) => new() {
    Key=Guid.NewGuid(), IssueDate=date??day.AddDays(1), Customer=buyer??other.Key, AlsoActsAsDeliveryNote=direct, SalesInventoryLocation=loc.Key, SalesOrder=order,
    Lines=[new(){Item=item.Key,Qty=qty,SalesUnitPrice=5m}]
};
SalesOrder Order(decimal qty) => new(){ Key=Guid.NewGuid(), Date=day.AddDays(1), Customer=customer.Key, Lines=[new(){Item=item.Key,Qty=qty,SalesUnitPrice=5m}] };
DeliveryNote Delivery(decimal qty, Guid order) => new(){Key=Guid.NewGuid(), DeliveryDate=day.AddDays(2), Customer=customer.Key, SalesOrder=order, InventoryLocation=a.Key, Lines=[new(){Item=item.Key,Qty=qty}]};
Guid CommitFor(string id, Guid key) {
    using var sql = new SQLiteConnection(Path.Combine(root,"Businesses",id+".manager"));
    return sql.Table<ApplicationData.Change>().ToArray().Where(x=>x.Object==key).OrderByDescending(x=>x.Timestamp).First().Commit;
}
try {
    Reopen();
    if(Environment.GetEnvironmentVariable("MANDI_CI_NETWORK")=="1") {
        var mode=typeof(ApplicationData).Assembly.GetType("ManagerServer.MandiDevelopmentMode",true)!;
        var compiled=(string?)mode.GetProperty("BuildCommit",BindingFlags.Static|BindingFlags.NonPublic)!.GetValue(null);
        Check(compiled==Environment.GetEnvironmentVariable("GITHUB_SHA")&&!string.IsNullOrEmpty(compiled),"compiled server commit must match CI candidate");
        Pass("P0 actual assembly metadata matches tested Commit SHA");
    }
    // Exercise the shared HTTP middleware without adding a fault-injection route.
    var httpErrors=typeof(ApplicationData).Assembly.GetType("ManagerServer.MandiHttpErrors",true)!.GetMethod("Invoke",BindingFlags.Static|BindingFlags.NonPublic)!;
    var errorContext=new DefaultHttpContext();
    errorContext.Response.Body=new MemoryStream();
    await (Task)httpErrors.Invoke(null,[errorContext,(Func<Task>)(()=>Task.FromException(new InvalidOperationException("SYNTHETIC_SECRET_PATH")) )])!;
    var errorBody=System.Text.Encoding.UTF8.GetString(((MemoryStream)errorContext.Response.Body).ToArray());
    Check(errorContext.Response.StatusCode==500&&errorBody.Length>0&&!errorBody.Contains("SYNTHETIC_SECRET_PATH")&&!errorBody.Contains("InvalidOperationException"),"unexpected HTTP exception redacted");
    Check(!errorContext.Response.Headers.ContainsKey("x-manager-exception"),"exception type header not exposed");
    var parse=typeof(UserResolutionMiddleware).GetMethod("TryParseBasic",BindingFlags.Static|BindingFlags.NonPublic)!;
    foreach(var header in new[]{"Basic","Basic !!!","Basic "+Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes("no-colon"))}) {
        object[] invalidHeaderArgs=[header,null!,null!];
        Check(!(bool)parse.Invoke(null,invalidHeaderArgs)!,"malformed Basic header must fail closed");
    }
    object[] good=["basic "+Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes("user:pass:word")),null!,null!];
    Check((bool)parse.Invoke(null,good)!&&Equals(good[1],"user")&&Equals(good[2],"pass:word"),"Basic parser preserves colon in password");
    Pass("P0 HTTP unexpected-error redaction and malformed Basic authentication");
    var basic=Fixture("basic");
    Reject(basic,"zero stock sale rejected before first purchase",Put(Sale(1m,a)));
    var buy=Purchase(10m,a); Save(basic,buy);
    Eq(Owned(basic,item),10m,"purchase ownership"); Eq(Physical(basic,item,a),10m,"purchase receipt"); Balanced(basic); Pass("purchase persisted");
    Reject(basic,"purchase 10, sale 11",Put(Sale(11m,a)));
    var duplicated=Sale(6m,a); duplicated.Lines=[new(){Item=item.Key,Qty=6m,SalesUnitPrice=5m},new(){Item=item.Key,Qty=5m,SalesUnitPrice=5m}];
    Reject(basic,"duplicate lines 6+5 over stock",Put(duplicated));
    Reject(basic,"same transaction key supplied twice",Put(buy.DeepClone()),Put(buy.DeepClone()));
    Reject(basic,"update and delete same transaction in batch",Put(buy.DeepClone()),new ApplicationData.DeleteAction(buy.Key));
    Save(basic,new InventoryUnitCost { Key=Guid.NewGuid(), InventoryItem=item.Key, Date=day, UnitCost=2m });
    var sale=Sale(10m,a); Save(basic,sale);
    Eq(Owned(basic,item),0m,"sold all ownership"); Eq(Physical(basic,item,a),0m,"sold all physical"); Balanced(basic);
    Eq(Value(basic,item),0m,"manual cost inventory value");
    Eq(Lines(basic).Where(x=>x.Transaction.Key==sale.Key && x.IsCostOfGoodsSold && x.ProfitAndLossAccount!=null).Sum(x=>x.BaseAmount),20m,"actual manual COGS");
    Pass("sale 10 and actual native manual cost / GL");
    Reject(basic,"additional sale after exhaustion",Put(Sale(1m,a)));
    Reject(basic,"delete historical purchase consumed by sale",new ApplicationData.DeleteAction(buy.Key));
    var moved=(PurchaseInvoice)buy.DeepClone(); moved.IssueDate=day.AddDays(3);
    Reject(basic,"move purchase after historical sale",Put(moved));
    var saleCommit=CommitFor(basic,sale.Key); Check((bool)Call(undo,basic,saleCommit)!,"sale undo failed");
    Eq(Owned(basic,item),10m,"undo ownership"); Eq(Physical(basic,item,a),10m,"undo physical"); Balanced(basic); Pass("undo sale persisted");

    var warehouse=Fixture("warehouse"); Save(warehouse,Purchase(40m,a),Purchase(60m,b));
    Reject(warehouse,"warehouse A cannot borrow B balance",Put(Sale(41m,a)));
    var beforeValue=Value(warehouse,item);
    Save(warehouse,new InventoryTransfer {Key=Guid.NewGuid(),Date=day.AddDays(1),InventoryLocation=a.Key,ToInventoryLocation=b.Key,Lines=[new(){Item=item.Key,Qty=20m}]});
    Eq(Owned(warehouse,item),100m,"transfer owned"); Eq(Physical(warehouse,item,a),20m,"transfer source"); Eq(Physical(warehouse,item,b),80m,"transfer destination"); Eq(Value(warehouse,item),beforeValue,"transfer value"); Balanced(warehouse); Pass("native transfer invariant");

    var reservation=Fixture("reservation"); Save(reservation,Purchase(100m,a)); var order=Order(30m); Save(reservation,order);
    Eq(Owned(reservation,item),100m,"order ownership"); Eq(Physical(reservation,item,a),100m,"order physical");
    Reject(reservation,"unrelated invoice 71 exceeds company free 70",Put(Sale(71m,a)));
    var linked=Sale(10m,a,customer.Key,false,order.Key); Save(reservation,linked);
    Eq(Owned(reservation,item),90m,"partial invoice ownership"); Eq(Physical(reservation,item,a),100m,"partial invoice no physical movement");
    Save(reservation,Delivery(10m,order.Key)); Eq(Owned(reservation,item),90m,"delivery does not reduce ownership twice"); Eq(Physical(reservation,item,a),90m,"partial physical delivery");
    Reject(reservation,"partial fulfillment leaves free 70",Put(Sale(71m,a)));
    var cancelled=(SalesOrder)order.DeepClone(); cancelled.Cancelled=true; Save(reservation,cancelled);
    Save(reservation,Sale(90m,a)); Eq(Physical(reservation,item,a),0m,"released balance consumed"); Balanced(reservation); Pass("partial fulfillment and cancellation without double posting (company level)");

    var package=Fixture("package"); Save(package,new InventoryUnitCost{Key=Guid.NewGuid(),InventoryItem=item.Key,Date=day,UnitCost=2m}); var carton=Purchase(100m,a); var line=carton.Lines[0];
    line.MandiPackageName="carton"; line.MandiPackageFactor=100m; line.MandiPackageQuantity=1m; line.MandiPackageBaseUnit="piece"; line.MandiPackageItemKey=item.Key.ToString();
    Save(package,carton); Save(package,Sale(25m,a)); Eq(Owned(package,item),75m,"package ownership"); Eq(Physical(package,item,a),75m,"package physical"); Eq(Value(package,item),150m,"package retained value at explicit manual cost"); Balanced(package); Pass("one carton 100, sale 25, 75 remaining");
    var bad=Purchase(99m,a); var bl=bad.Lines[0]; bl.MandiPackageName="carton"; bl.MandiPackageFactor=100m; bl.MandiPackageQuantity=1m; bl.MandiPackageBaseUnit="piece"; bl.MandiPackageItemKey=item.Key.ToString();
    Reject(package,"inconsistent base unit quantity rejected",Put(bad));

    var receiving=Fixture("receiving"); var financialPurchase=Purchase(10m,a); financialPurchase.AlsoActsAsGoodsReceipt=false; Save(receiving,financialPurchase);
    Eq(Owned(receiving,item),10m,"invoice ownership"); Eq(Physical(receiving,item,a),0m,"not received yet");
    Reject(receiving,"owned but not physically received cannot be shipped",Put(Sale(1m,a)));
    Save(receiving,new GoodsReceipt {Key=Guid.NewGuid(),Date=day.AddDays(1),Supplier=supplier.Key,PurchaseInvoice=financialPurchase.Key,InventoryLocation=a.Key,Lines=[new(){Item=item.Key,Qty=10m}]});
    Eq(Physical(receiving,item,a),10m,"goods receipt"); Eq(Owned(receiving,item),10m,"receipt does not increase ownership twice"); Balanced(receiving); Pass("separate purchase and goods receipt");

    var returns=Fixture("returns"); Save(returns,Purchase(10m,a)); var returnedSale=Sale(4m,a); Save(returns,returnedSale);
    Save(returns,new CreditNote{Key=Guid.NewGuid(),IssueDate=day.AddDays(2),Customer=other.Key,SalesInvoice=returnedSale.Key,AlsoActsAsDeliveryNote=true,SalesInventoryLocation=a.Key,Lines=[new(){Item=item.Key,Qty=2m,SalesUnitPrice=5m}]});
    Eq(Owned(returns,item),8m,"sales return owned"); Eq(Physical(returns,item,a),8m,"sales return physical");
    DebitNote ReturnPurchase(decimal qty)=>new(){Key=Guid.NewGuid(),IssueDate=day.AddDays(3),Supplier=supplier.Key,AlsoActsAsGoodsReceipt=true,PurchaseInventoryLocation=a.Key,Lines=[new(){Item=item.Key,Qty=qty,PurchaseUnitPrice=2m}]};
    Save(returns,ReturnPurchase(3m)); Eq(Owned(returns,item),5m,"purchase return owned"); Eq(Physical(returns,item,a),5m,"purchase return physical"); Balanced(returns); Pass("native sales and purchase return movements");
    Reject(returns,"purchase return 6 from 5",Put(ReturnPurchase(6m)));

    var production=Fixture("production"); Save(production,Purchase(10m,a));
    ProductionOrder Make(decimal qty)=>new(){Key=Guid.NewGuid(),Date=day.AddDays(1),AutomaticReference=true,InventoryLocation=a.Key,FinishedInventoryItem=finished.Key,Qty=1m,BillOfMaterials=[new(){BillOfMaterials=item.Key,Qty=qty}]};
    Reject(production,"production consumption 11 from 10",Put(Make(11m)));
    Save(production,Make(4m)); Eq(Physical(production,item,a),6m,"raw material consumption"); Eq(Physical(production,finished,a),1m,"finished output"); Balanced(production); Pass("production consumes actual raw material once");

    var concurrent=Fixture("concurrent"); Save(concurrent,Purchase(10m,a));
    using(var start=new Barrier(2)) {
        async Task<bool> TrySale() => await Task.Run(()=>{ if(!start.SignalAndWait(TimeSpan.FromSeconds(15))) throw new TimeoutException("Concurrent test barrier"); try { Save(concurrent,Sale(6m,a)); return true; } catch(Exception ex) when(ex.GetType().Name=="BadRequestException"){return false;} });
        var results=await Task.WhenAll(TrySale(),TrySale()); Check(results.Count(x=>x)==1,"concurrent oversell was not atomically rejected");
    }
    Eq(Physical(concurrent,item,a),4m,"concurrent physical"); Eq(Owned(concurrent,item),4m,"concurrent ownership"); Balanced(concurrent); Pass("two same-process concurrent sales of 6 from 10");
    // Exercise the actual business photo path and accounting writes on the SAME synthetic company.
    var mediaCompany=Fixture("media-ledger-concurrent");
    Save(mediaCompany,Purchase(100m,a));
    var mediaChange=businessType.GetMethod("ChangeMandiItemPhotos",instance)!;
    var mediaRead=businessType.GetMethod("GetImage",instance)!;
    var otherCompany=Fixture("media-isolation");
    var sample=Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC");
    using(var phase=new Barrier(2)) {
        void Sync() { if(!phase.SignalAndWait(TimeSpan.FromSeconds(20))) throw new TimeoutException("media ledger barrier"); }
        var accounting=Task.Run(()=> {
            for(int n=0;n<8;n++) {
                Sync();
                Save(mediaCompany,Sale(1m,a));
                Eq(Owned(mediaCompany,item),99m-n,"concurrent media owned");
                Sync();
            }
        });
        var media=Task.Run(()=> {
            for(int n=0;n<8;n++) {
                Sync();
                Call(mediaChange,mediaCompany,item.Key,"add",Guid.Empty,new byte[][]{sample},"media-test");
                var current=(Tuple<byte[],string>)Call(mediaRead,mediaCompany,item.Key)!;
                Check(current.Item1.SequenceEqual(sample),"concurrent media read");
                Call(mediaChange,mediaCompany,item.Key,"delete-primary",Guid.Empty,Array.Empty<byte[]>(),"media-test");
                Sync();
            }
        });
        await Task.WhenAll(accounting,media);
    }
    Eq(Owned(mediaCompany,item),92m,"final media concurrent owned");
    Eq(Physical(mediaCompany,item,a),92m,"final media concurrent physical");
    Balanced(mediaCompany);
    Check(Call(mediaRead,mediaCompany,item.Key)==null,"deleted image remains absent");
    Check(Call(mediaRead,otherCompany,item.Key)==null,"same item ID in other company does not expose image");
    var beforePhoto=LedgerFingerprint(mediaCompany);
    // A different thread owns the actual native business monitor. Media must return busy,
    // not wait indefinitely or change committed accounting/image state.
    var lockedDb=Db(mediaCompany);
    using (var acquired=new ManualResetEventSlim(false))
    using (var release=new ManualResetEventSlim(false))
    {
        var holder=Task.Run(()=> { lock(lockedDb) { acquired.Set(); if(!release.Wait(TimeSpan.FromSeconds(20))) throw new TimeoutException("test lock release"); } });
        try {
            Check(acquired.Wait(TimeSpan.FromSeconds(5)),"media lock fixture acquired");
            var clock=System.Diagnostics.Stopwatch.StartNew();
            bool rejected=false;
            try { Call(mediaChange,mediaCompany,item.Key,"add",Guid.Empty,new byte[][]{sample},"media-lock-test"); }
            catch(Exception ex) when(ex.GetType().Name=="MediaBusyException") { rejected=true; }
            Check(rejected&&clock.Elapsed<TimeSpan.FromSeconds(12),"media lock wait bounded");
        } finally { release.Set(); await holder; }
    }
    Check(Call(mediaRead,mediaCompany,item.Key)==null&&LedgerFingerprint(mediaCompany)==beforePhoto,"busy media leaves image and ledger unchanged");
    Pass("P0 bounded media business-lock admission and unchanged state");
    Call(mediaChange,mediaCompany,item.Key,"add",Guid.Empty,new byte[][]{sample},"media-test");
    Check(LedgerFingerprint(mediaCompany)==beforePhoto,"image mutation must not alter native ledger");
    Reopen();
    Check(((Tuple<byte[],string>)Call(mediaRead,mediaCompany,item.Key)!).Item1.SequenceEqual(sample),"image survives reopen");
    Eq(Owned(mediaCompany,item),92m,"media reopen owned");
    Eq(Physical(mediaCompany,item,a),92m,"media reopen physical");
    Check(LedgerFingerprint(mediaCompany)==beforePhoto,"media reopen ledger unchanged");
    Pass("concurrent native photo writes, reads, deletions and sales; company isolation and reopen");
    // Invoke actual HTTP handler methods with synthetic request contexts and native authorization.
    // This exercises handler boundaries, not real Kestrel transport, login middleware or browser.
    var handlerType=typeof(Database).Assembly.GetType("ManagerServer.HttpHandlers.Businesses.Business.InventoryItems.MandiInventoryPhoto",true)!;
    using var mediaServices=new ServiceCollection().AddSingleton(ApplicationData.Instance).AddLogging().BuildServiceProvider();
    var viewer=new UserRecord{Username="p0-viewer",Type=UserType.Restricted,Businesses=[mediaCompany]};
    Save(mediaCompany,new UserPermissions{Key=Guid.NewGuid(),Username=viewer.Username,
        Namespaces=new(){{"InventoryItems",true}},Namespaces2=new(){{"InventoryItems",PermittedActions.View}}});
    var admin=new UserRecord{Username="p0-admin",Type=UserType.Administrator};
    (ManagerServer.HttpHandlers.HttpHandler Handler,DefaultHttpContext Context) MediaRequest(string company,UserRecord user,bool write=false,string origin="http://127.0.0.1:15994") {
        var ctx=new DefaultHttpContext { RequestServices=mediaServices };
        ctx.Response.Body=new MemoryStream();
        ctx.Request.Scheme="http";ctx.Request.Host=new HostString("127.0.0.1",15994);
        ctx.Request.Method=write?"POST":"GET";
        ctx.Request.Headers["Origin"]=origin;
        ctx.Connection.RemoteIpAddress=System.Net.IPAddress.Loopback;
        if(user!=null)ctx.SetManagerUser(user);
        if(write) {
            const string boundary="mandi-synthetic-p0";
            ctx.Request.ContentType="multipart/form-data; boundary="+boundary;
            var body=new MemoryStream();
            void Part(string value)=>body.Write(System.Text.Encoding.UTF8.GetBytes(value));
            Part("--"+boundary+"\r\nContent-Disposition: form-data; name=\"action\"\r\n\r\nadd\r\n");
            Part("--"+boundary+"\r\nContent-Disposition: form-data; name=\"photo\"; filename=\"sample.png\"\r\nContent-Type: image/png\r\n\r\n");
            body.Write(sample);Part("\r\n--"+boundary+"--\r\n");body.Position=0;
            ctx.Request.Body=body;ctx.Request.ContentLength=body.Length;
        }
        var handler=(ManagerServer.HttpHandlers.HttpHandler)Activator.CreateInstance(handlerType,true)!;
        handler.HttpContext=ctx;
        handlerType.GetField("Business")!.SetValue(handler,company);
        handlerType.GetField("Item")!.SetValue(handler,item.Key);
        return (handler,ctx);
    }
    // Gallery handler addresses secondary photo keys, not the native primary image.
    Call(mediaChange,mediaCompany,item.Key,"add",Guid.Empty,new byte[][]{sample},"media-test");
    Guid secondary;
    using(var sql=new SQLiteConnection(Path.Combine(root,"Businesses",mediaCompany+".manager"))) {
        secondary=sql.Table<ApplicationData.MandiItemPhoto>().ToArray().Single(x=>x.Item==item.Key).Key;
    }
    var read=MediaRequest(mediaCompany,viewer);
    handlerType.GetField("Photo")!.SetValue(read.Handler,secondary);
    await read.Handler.Get();
    Check(read.Context.Response.StatusCode==200&&((MemoryStream)read.Context.Response.Body).ToArray().SequenceEqual(sample),"authorized secondary handler returns image; status="+read.Context.Response.StatusCode);
    var unauthorized=MediaRequest(otherCompany,viewer);
    handlerType.GetField("Photo")!.SetValue(unauthorized.Handler,secondary);
    await unauthorized.Handler.Get();
    Check(unauthorized.Context.Response.StatusCode==403&&unauthorized.Context.Response.Body.Length==0,"cross-company handler read denied");
    var crossItem=MediaRequest(mediaCompany,admin);
    handlerType.GetField("Item")!.SetValue(crossItem.Handler,finished.Key);
    handlerType.GetField("Photo")!.SetValue(crossItem.Handler,secondary);
    await crossItem.Handler.Get();
    Check(crossItem.Context.Response.StatusCode==404,"cross-item photo key denied");
    var forbidden=MediaRequest(mediaCompany,viewer,true);
    await forbidden.Handler.Post();
    Check(forbidden.Context.Response.StatusCode==403,"view-only handler mutation denied");
    var originRejected=MediaRequest(mediaCompany,admin,true,"https://unapproved.invalid");
    await originRejected.Handler.Post();
    Check(originRejected.Context.Response.StatusCode==403,"unapproved origin denied");
    var missingOrigin=MediaRequest(mediaCompany,admin,true,"");
    await missingOrigin.Handler.Post();
    Check(missingOrigin.Context.Response.StatusCode==403,"missing origin denied");
    var oversized=MediaRequest(mediaCompany,admin,true);
    oversized.Context.Request.ContentLength=21*1024*1024;
    await oversized.Handler.Post();
    Check(oversized.Context.Response.StatusCode==413,"oversized multipart request denied");
    var uploadSlots=(SemaphoreSlim)handlerType.GetField("UploadSlots",BindingFlags.Static|BindingFlags.NonPublic)!.GetValue(null)!;
    uploadSlots.Wait();uploadSlots.Wait();
    try {
        var busyUpload=MediaRequest(mediaCompany,admin,true);
        await busyUpload.Handler.Post();
        Check(busyUpload.Context.Response.StatusCode==429&&busyUpload.Context.Response.Headers["Retry-After"]=="3","HTTP admission busy returns 429 with retry header");
    } finally {uploadSlots.Release(2);}
    Check(LedgerFingerprint(mediaCompany)==beforePhoto,"handler rejections leave ledger unchanged");
    var successful=MediaRequest(otherCompany,admin,true);
    await successful.Handler.Post();
    Check(successful.Context.Response.StatusCode==302,"authorized multipart handler upload redirects");
    Check(((Tuple<byte[],string>)Call(mediaRead,otherCompany,item.Key)!).Item1.SequenceEqual(sample),"authorized handler persists correct company image");
    Pass("P0 native media handler authorization, origin, size, busy and multipart save");

    var persisted=Fingerprint(concurrent); var journal=LedgerFingerprint(concurrent);
    Reopen(); Eq(Physical(concurrent,item,a),4m,"reopen physical"); Eq(Owned(concurrent,item),4m,"reopen ownership"); Check(Fingerprint(concurrent)==persisted,"reopen changed persisted records"); Check(LedgerFingerprint(concurrent)==journal,"reopen changed ledger"); Balanced(concurrent); Pass("restart/reopen SQLite and reconcile native ledger");
    // ARCH-002-B: real child termination on isolated copies of native accounting records.
    // Generate the expected sale and audit row using Businesses.Process, not fabricated ledger data.
    var crashFixture=Fixture("crash-reference");
    Save(crashFixture,Purchase(10m,a)); Balanced(crashFixture);
    var beforeCrashDisk=Fingerprint(crashFixture);
    var beforeCrashLedger=LedgerFingerprint(crashFixture);
    var beforeCrashPath=Path.Combine(root,"crash-baseline.sqlite");
    var expectedCrashPath=Path.Combine(root,"crash-expected.sqlite");
    using(var sql=new SQLiteConnection(Path.Combine(root,"Businesses",crashFixture+".manager"))) {
        sql.Pragma("journal_mode=DELETE"); sql.Backup(beforeCrashPath);
    }
    var crashSale=Sale(3m,a);Save(crashFixture,crashSale);
    var afterCrashDisk=Fingerprint(crashFixture);var afterCrashLedger=LedgerFingerprint(crashFixture);
    Eq(Owned(crashFixture,item),7m,"native expected crash sale");Balanced(crashFixture);
    using(var sql=new SQLiteConnection(Path.Combine(root,"Businesses",crashFixture+".manager")))sql.Backup(expectedCrashPath);
    File.WriteAllText(Path.Combine(root,".arch002-synthetic-crash"),"test-only");
    foreach(var phase in new[]{"before","commit","after"}){
        var company="crash-"+phase;
        var file=Path.Combine(root,"Businesses",company+".manager");
        File.Copy(beforeCrashPath,file,false);
        using var reader=phase=="commit"?new SQLiteConnection(file):null;
        var readTx=reader?.BeginTransaction();
        if(reader!=null){
            Check(reader.ExecuteScalar<string>("PRAGMA journal_mode")=="delete","rollback journal required for blocked COMMIT fixture");
            Check(reader.ExecuteScalar<int>("SELECT count(*) FROM Objects")>0,"reader holds actual SQLite shared lock");
        }
        var executable=Environment.ProcessPath!;
        var start=new System.Diagnostics.ProcessStartInfo(executable){UseShellExecute=false,RedirectStandardOutput=true,RedirectStandardError=true};
        if(Path.GetFileNameWithoutExtension(executable).Equals("dotnet",StringComparison.OrdinalIgnoreCase))
            start.ArgumentList.Add(System.Reflection.Assembly.GetEntryAssembly()!.Location);
        foreach(var arg in new[]{"--arch002-crash-child",root,phase,crashSale.Key.ToString()})start.ArgumentList.Add(arg);
        using var child=System.Diagnostics.Process.Start(start)!;
        try {
            var signal=await child.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(10));
            Check(signal==(phase=="before"?"BEFORE":phase=="commit"?"COMMIT-ENTER":"COMMITTED"),"crash boundary not reached: "+phase);
            if(phase=="commit"){
                // Reader prevents the writer's exclusive commit lock; no successful COMMIT may be reported.
                var next=child.StandardOutput.ReadLineAsync();
                Check(await Task.WhenAny(next,Task.Delay(350))!=next&&!child.HasExited,"writer must remain blocked inside COMMIT");
            }
        } finally {
            if(!child.HasExited)child.Kill(entireProcessTree:true);
            await child.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(10));
        }
        readTx?.Dispose(); // Release reader only after confirmed child termination.
        using(var verify=new SQLiteConnection(file)){
            Check(verify.ExecuteScalar<string>("PRAGMA integrity_check")=="ok","SQLite integrity after kill: "+phase);
            Check(verify.Table<ApplicationData.Change>().ToArray().Count(x=>x.Object==crashSale.Key)==(phase=="after"?1:0),"no duplicate or partial audit record");
        }
        Reopen();
        Check(Fingerprint(company)==(phase=="after"?afterCrashDisk:beforeCrashDisk),"exact native object/audit recovery "+phase);
        Check(LedgerFingerprint(company)==(phase=="after"?afterCrashLedger:beforeCrashLedger),"exact native ledger recovery "+phase);
        Eq(Owned(company,item),phase=="after"?7m:10m,"stock recovery "+phase);
        Balanced(company);
        Pass("ARCH-002 crash "+phase+" actual process killed; SQLite integrity, object/audit, native ledger and inventory preserved");
    }
    // Opt-in synthetic preview catalog; never runs in ordinary release fixture generation.
    if (Environment.GetEnvironmentVariable("MANDI_PREVIEW_CATALOG") == "1") {
        const string catalog = "MANDI-DEMO-100";
        ((Task)Call(create,catalog)!).GetAwaiter().GetResult(); Db(catalog);
        var groups = new[] {
            ("الأرز والحبوب", "كغم", new[]{"رز بسمتي 1121","رز بسمتي 1718","رز عنبر","رز مصري","رز قصير الحبة","برغل","عدس أحمر","عدس بني","حمص حب","فاصوليا بيضاء"}),
            ("اللحوم والدواجن", "كغم", new[]{"دجاج كامل","صدر دجاج","فخذ دجاج","جناح دجاج","لحم غنم","ضلع غنم","زند غنم","لحم عجل","سمك كارب","سمك بلطي"}),
            ("الزيوت والدهون", "لتر", new[]{"زيت دوار الشمس","زيت ذرة","زيت صويا","زيت زيتون","زيت قلاية","زيت كانولا","زيت سمسم","زيت نخيل","زيت خليط","زيت نباتي"}),
            ("الخضروات", "كغم", new[]{"طماطم","خيار","بصل أبيض","بصل أحمر","بطاطا","جزر","باذنجان","فلفل أخضر","ثوم","ليمون"}),
            ("البهارات", "كغم", new[]{"كمون","كركم","كزبرة","هيل","قرفة","فلفل أسود","بابريكا","بهارات مندي","بهارات مظبي","ملح"}),
            ("الصوصات", "كغم", new[]{"ثومية","رانش","ثاوزند آيلاند","سويت تشيلي","تكساس","باربيكيو","صوص ألماني","صوص هولندي","كاتشب","مايونيز"}),
            ("المشروبات", "قطعة", new[]{"ماء صغير","ماء كبير","كولا","مشروب ليمون","عصير برتقال","عصير تفاح","لبن","شاي بارد","مشروب رمان","مشروب شعير"}),
            ("التعبئة والتغليف", "قطعة", new[]{"علبة رز","علبة لحم","علبة دجاج","كاسة مقبلات","غطاء كاسة","ملعقة","شوكة","كيس سفري","صحن ورقي","علبة صوص"}),
            ("مواد التنظيف", "قطعة", new[]{"سائل جلي","منظف أرضيات","معقم","إسفنجة","قفازات","مناديل","أكياس نفايات","فرشاة","مساحة","منظف زجاج"}),
            ("المقبلات", "كغم", new[]{"حمص","بابا غنوج","تفاحية","باذنجانية","سلطة خضراء","طرشي","لبن خيار","متبل","تبولة","سلطة ملفوف"})
        };
        var demoSupplier = new Supplier { Key=Guid.NewGuid(), Name="مورد تجريبي" };
        var demoLocation = new CustomInventoryLocation { Key=Guid.NewGuid(), Name="مخزن تجريبي" };
        Save(catalog,demoSupplier,demoLocation);
        // CI-only: enable every registered native tab on the isolated synthetic company.
        if (Environment.GetEnvironmentVariable("MANDI_CI_ALL_TABS") == "1") {
            var tabs = Db(catalog).Single<Tabs>();
            foreach (var property in typeof(Tabs).GetProperties().Where(p => p.PropertyType == typeof(bool) && p.CanWrite && p.GetCustomAttributes(false).Any(a => a.GetType().Name == "TabSwitchAttribute"))) property.SetValue(tabs, true);
            Save(catalog, tabs);
        }
        var imageWriter=businessType.GetMethod("InsertOrReplaceImage",instance)!;
        var imageReader=businessType.GetMethod("GetImage",instance)!;
        var pngType=typeof(ApplicationData).Assembly.GetType("ManagerServer.MandiImageValidation",true)!;
        var encode=pngType.GetMethod("EncodePng",BindingFlags.Static|BindingFlags.NonPublic)!;
        var validate=pngType.GetMethod("Validate",BindingFlags.Static|BindingFlags.NonPublic)!;
        int index=0;
        foreach(var group in groups) {
            var cat=new MandiInventoryCategory { Key=Guid.NewGuid(),Name=group.Item1 };
            Save(catalog,cat);
            foreach(var name in group.Item3) {
                index++;
                var entry=new InventoryItem { Key=Guid.NewGuid(),ItemName=name,ItemCode=$"DEMO-{index:D3}",UnitName=group.Item2,MandiCategory=cat.Key,MandiPreferredSupplier=demoSupplier.Key,ReorderPoint=true,QtyDesired=20m };
                Save(catalog,entry);
                decimal qty=index%10==0?0m:index%10==1?5m:30m+index*2m;
                if(qty>0m) Save(catalog,new PurchaseInvoice { Key=Guid.NewGuid(),IssueDate=day,Supplier=demoSupplier.Key,AlsoActsAsGoodsReceipt=true,PurchaseInventoryLocation=demoLocation.Key,Lines=[new(){Item=entry.Key,Qty=qty,PurchaseUnitPrice=100m+index}] });
                Eq(Owned(catalog,entry),qty,"demo ownership");
                Eq(Physical(catalog,entry,demoLocation),qty,"demo physical");
                // Locally generated abstract category thumbnails; not product photographs.
                if(index%10!=0) {
                    const int w=96,h=96;
                    var pixels=new byte[w*h*3];
                    for(int y=0;y<h;y++) for(int x=0;x<w;x++) {
                        int k=(y*w+x)*3;
                        bool tile=x>=16&&x<80&&y>=16&&y<80;
                        bool band=tile&&y>=40&&y<56;
                        pixels[k]=(byte)(band?245:tile?45+index%10*13:240);
                        pixels[k+1]=(byte)(band?245:tile?90+index/10*10:244);
                        pixels[k+2]=(byte)(band?245:tile?100+index%7*11:246);
                    }
                    var png=(byte[])encode.Invoke(null,[pixels,w,h,3])!;
                    Check((string?)validate.Invoke(null,[png])=="image/png","demo image validation");
                    Call(imageWriter,catalog,entry.Key,png,"image/png");
                    Check(Call(imageReader,catalog,entry.Key)!=null,"demo image persisted");
                }
            }
        }
        if (Environment.GetEnvironmentVariable("MANDI_CI_NETWORK") == "1") {
            Save(catalog,new UserPermissions{Key=Guid.NewGuid(),Username="p0-ci-viewer",
                Namespaces=new(){{"InventoryItems",true}},Namespaces2=new(){{"InventoryItems",PermittedActions.View}}});
        }
        Check(index==100,"demo count"); Balanced(catalog);
        Pass("100 synthetic items, 10 categories, 90 generated thumbnails, native purchase balances");
    }
    var exportDir = Environment.GetEnvironmentVariable("MANDI_CI_FIXTURE_EXPORT");
    if (!string.IsNullOrWhiteSpace(exportDir)) {
        Directory.CreateDirectory(Path.Combine(exportDir,"Businesses"));
        foreach(var file in Directory.GetFiles(Path.Combine(root,"Businesses"))) File.Copy(file,Path.Combine(exportDir,"Businesses",Path.GetFileName(file)),false);
        // Credentials are generated only for disposable loopback CI fixtures, never application defaults.
        if (Environment.GetEnvironmentVariable("MANDI_CI_NETWORK") == "1") {
            var secret=Environment.GetEnvironmentVariable("MANDI_CI_NETWORK_PASSWORD");
            Check(!string.IsNullOrWhiteSpace(secret)&&secret.Length>=16,"network fixture password required");
            var userDir=Path.Combine(exportDir,"Users"); Directory.CreateDirectory(userDir);
            foreach(var user in new[]{
                new UserRecord{Username="administrator",Name="Synthetic administrator",Type=UserType.Administrator},
                new UserRecord{Username="p0-ci-viewer",Name="Synthetic viewer",Type=UserType.Restricted,Businesses=["MANDI-DEMO-100"]}
            }) {
                user.Password=BCrypt.Net.BCrypt.HashPassword(secret);
                using var userFile=new FileStream(Path.Combine(userDir,user.Username),FileMode.CreateNew);
                ProtoBuf.Serializer.Serialize(userFile,user);
            }
        }
    }
    Console.WriteLine($"INVENTORY PERSISTENCE: {passed} cases passed; one process, synthetic fixtures, no browser or full financial statement comparison.");
} finally {
    setInstance.Invoke(null,[priorInstance]);
    // Only remove our own uniquely named fixture, never existing business data.
    try { Directory.Delete(root,true); } catch(IOException) { Console.Error.WriteLine("Fixture retained at "+root); }
}
