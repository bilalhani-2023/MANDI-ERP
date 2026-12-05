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
    if(db.OfType<InventoryItem>().Length!=total)throw new Exception("Fixture count mismatch "+id);
    Console.WriteLine("Native fixture "+id+" created.");
}
