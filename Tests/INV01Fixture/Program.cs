using System.Reflection;
using ManagerServer;
using ManagerServer.Model;
using BusinessObject = ManagerServer.Model.Object;

// CI-only native synthetic fixture generator. Never targets an existing business.
if (args.Length != 1 || Environment.GetEnvironmentVariable("GITHUB_ACTIONS") != "true") throw new Exception("CI fixture only");
var root = Path.GetFullPath(args[0]);
if (Directory.Exists(root)) throw new Exception("Fixture destination must be new");
Directory.CreateDirectory(root);
var app = new ApplicationData(new ManagerServer.FileSystem(root), null);
const BindingFlags flags = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;
typeof(ApplicationData).GetProperty("Instance")!.GetSetMethod(true)!.Invoke(null,[app]);
var businesses = typeof(ApplicationData).GetField("Businesses", flags)!.GetValue(app)!;
var type = businesses.GetType();
var create = type.GetMethod("CreateAsync", flags)!;
var get = type.GetMethod("Get", flags)!;
var process = type.GetMethod("Process", flags,null,[typeof(string),typeof(ApplicationData.Action[]),typeof(string)],null)!;
void Save(string id, IEnumerable<BusinessObject> docs) => process.Invoke(businesses,[id,docs.Select(x=>(ApplicationData.Action)new ApplicationData.CreateOrUpdateAction(x)).ToArray(),"inv01-ci"]);
// Assert the exact server presentation policy; no accounting mutation or JS calculation.
var inventoryHandler=typeof(ApplicationData).Assembly.GetType("ManagerServer.HttpHandlers.Businesses.Business.InventoryItems.InventoryItems",true)!;
var statusMethod=inventoryHandler.GetMethod("MandiStockStatus",BindingFlags.Static|BindingFlags.NonPublic)!;
void Status(bool inactive,decimal physical,decimal owned,decimal available,decimal? desired,string expected)
{
    var actual=(string)statusMethod.Invoke(null,[inactive,physical,owned,available,desired])!;
    if(actual!=expected)throw new Exception("Stock status mismatch: "+actual+" vs "+expected);
}
Status(false,10,-1,8,null,"negative"); Status(false,-1,5,3,null,"negative");
Status(true,10,-1,8,null,"negative"); Status(false,10,10,-1,null,"negative");
Status(false,0,0,0,null,"out"); Status(false,10,10,2,5,"low");
Status(false,10,10,8,5,"sellable"); Status(true,10,10,8,5,"inactive");
Console.WriteLine("PASS 8 server stock presentation combinations.");
var users=typeof(ApplicationData).GetField("Users",flags)!.GetValue(app)!;
var saveUser=users.GetType().GetMethod("Save",flags)!;
var password=BCrypt.Net.BCrypt.HashPassword("inv01-ci-only-password");
foreach(var user in new[]{
    new UserRecord{Username="inv-admin",Name="Fixture administrator",Type=UserType.Administrator,Password=password},
    new UserRecord{Username="inv-reader",Name="Fixture reader",Type=UserType.Restricted,Password=password,Businesses=["INV01-50"]},
    new UserRecord{Username="inv-denied",Name="Fixture denied",Type=UserType.Restricted,Password=password,Businesses=["INV01-50"]}
}) ((Task)saveUser.Invoke(users,[user])!).GetAwaiter().GetResult();
var changePhotos=type.GetMethod("ChangeMandiItemPhotos",flags)!;
var image=Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAlgAAAEsCAIAAACQX1rBAAAEhElEQVR4nO3VQQEAEADAQESQTxPlxfDYXYL9Nve5AwCq1u8AAPjJCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0h53ygNB2mTmrwAAAABJRU5ErkJggg==");
foreach(var total in new[]{0,50,404,1000,10000})
{
    var id = "INV01-"+total;
    ((Task)create.Invoke(businesses,[id])!).GetAwaiter().GetResult();
    var db=(Database)get.Invoke(businesses,[id])!;
    if(db.Status!=Database.DatabaseStatus.Ready)throw new Exception("Fixture business failed");
    var tabs=db.Single<Tabs>();tabs.InventoryItems=true;
    var rice=new MandiInventoryCategory{Key=Guid.NewGuid(),Name="الأرز"};
    var oil=new MandiInventoryCategory{Key=Guid.NewGuid(),Name="Oil"};
    var supplier=new Supplier{Key=Guid.NewGuid(),Name="Fixture supplier"};
    var loc=new CustomInventoryLocation{Key=Guid.NewGuid(),Name="Fixture warehouse"};
    Save(id,[tabs,rice,oil,supplier,loc]);
    var items=Enumerable.Range(0,total).Select(i=>new InventoryItem{Key=Guid.NewGuid(),ItemCode="SKU-"+i.ToString("D5"),ItemName=(i%4) switch{0=>"أَرُزّ ١٢",1=>"Rice 12",2=>string.Concat(Enumerable.Repeat("زيت نباتي طويل الاسم ",8)),_=>"Oil 20"},UnitName="kg",MandiCategory=i%2==0?rice.Key:oil.Key}).ToArray();
    foreach(var batch in items.Chunk(500))Save(id,batch);
    if(total>0) Save(id,[new PurchaseInvoice{Key=Guid.NewGuid(),IssueDate=new DateTime(2026,1,1),Supplier=supplier.Key,AlsoActsAsGoodsReceipt=true,PurchaseInventoryLocation=loc.Key,Lines=[new(){Item=items[0].Key,Qty=10m,PurchaseUnitPrice=2m}]}]);
    if(total>0)changePhotos.Invoke(businesses,[id,items[0].Key,"add",Guid.Empty,new[]{image},"inv01-ci"]);
    if(total==50)
    {
        var reader = new UserPermissions{Key=Guid.NewGuid(),Username="inv-reader",AccessType=ManagerServer.Model.Enums.UserPermissionsAccessType.CustomAccess,Namespaces=new(){["InventoryItems"]=true},Namespaces2=new(){["InventoryItems"]=PermittedActions.View}};
        var denied = new UserPermissions{Key=Guid.NewGuid(),Username="inv-denied",AccessType=ManagerServer.Model.Enums.UserPermissionsAccessType.CustomAccess,Namespaces=new(){["InventoryItems"]=false},Namespaces2=new(){["InventoryItems"]=null}};
        Save(id,[reader,denied]);
        const string inventoryNamespace = "ManagerServer.HttpHandlers.Businesses.Business.InventoryItems";
        var persisted = db.OfType<UserPermissions>();
        var savedReader = persisted.Single(x=>x.Username=="inv-reader");
        var savedDenied = persisted.Single(x=>x.Username=="inv-denied");
        if(!savedReader.CanView(inventoryNamespace)||savedReader.CanCreate(inventoryNamespace)||savedReader.CanUpdate(inventoryNamespace)||savedReader.CanDelete(inventoryNamespace)||savedDenied.CanView(inventoryNamespace))
            throw new Exception("Persisted fixture permission semantics mismatch");
        Console.WriteLine("PASS persisted native reader and denied permission model.");
    }
    if(db.OfType<InventoryItem>().Length!=total)throw new Exception("Fixture count mismatch "+id);
    Console.WriteLine("Native fixture "+id+" created.");
}
