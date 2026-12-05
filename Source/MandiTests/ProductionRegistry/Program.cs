using System.Reflection;
using ManagerServer;
using ManagerServer.Model;
using ManagerServer.Orm;
using BusinessObject = ManagerServer.Model.Object;

// Uses the real production registry and SQLite ORM. No live business file.
var registry = typeof(Database).Assembly.GetType("ManagerServer.MandiProductionNumber", true)!;
var prepare = registry.GetMethod("Prepare", BindingFlags.Static | BindingFlags.NonPublic)!;
var path = Path.Combine(Path.GetTempPath(), "mandi-registry-" + Guid.NewGuid().ToString("N") + ".db");
var date = new DateTime(2026, 12, 4);
Database State(params ProductionOrder[] orders) {
    var db = new Database();
    var objects = new TypePartitionedDictionary<Guid, BusinessObject>();
    foreach (var order in orders) objects.Add(order.Key, order);
    db.SetData(new(), objects, new(), false);
    return db;
}
void Run(SQLiteConnection sql, Database db, bool commit, bool restoring, params ApplicationData.Action[] actions) {
    using var tx = sql.BeginTransaction();
    try { prepare.Invoke(null, new object[] {db, sql, tx, actions, restoring}); }
    catch (TargetInvocationException e) when(e.InnerException != null) { throw e.InnerException; }
    if (commit) tx.Commit();
}
ProductionOrder Auto() => new() { Date = date, AutomaticReference = true };
ApplicationData.Action Save(ProductionOrder o) => new ApplicationData.CreateOrUpdateAction(o);
void Eq(string actual, string expected) { if(actual != expected) throw new Exception($"Expected {expected}, got {actual}"); Console.WriteLine("PASS " + expected); }
try {
    using (var sql = new SQLiteConnection(path)) {
        using (var tx = sql.BeginTransaction()) { tx.CreateTable<ApplicationData.Change>(); tx.Commit(); }
        var deleted = new ProductionOrder {Key=Guid.NewGuid(),Date=date,Reference="PRD-2026-000004"};
        var historical = ApplicationData.Object.From(deleted);
        using (var tx = sql.BeginTransaction()) { tx.Insert(new ApplicationData.Change {Key=Guid.NewGuid(),Object=deleted.Key,ContentTypeBefore=historical.ContentType,ContentBefore=historical.Content}); tx.Commit(); }
        var a=Auto(); var b=Auto(); Run(sql,State(),true,false,Save(a),Save(b));
        Eq(a.Reference,"PRD-2026-000005"); Eq(b.Reference,"PRD-2026-000006");
        var rollback=Auto(); Run(sql,State(),false,false,Save(rollback)); Eq(rollback.Reference,"PRD-2026-000007");
        var c=Auto(); Run(sql,State(),true,false,Save(c)); Eq(c.Reference,"PRD-2026-000007");
        var reused=new ProductionOrder {Date=date,Reference="prd-2026-000005"};
        try { Run(sql,State(),true,false,Save(reused)); throw new Exception("Duplicate accepted"); }
        catch(Exception e) when(e.GetType().Name == "BadRequestException") { Console.WriteLine("PASS historical duplicate rejected"); }
        Run(sql,State(),true,true,Save(a)); Eq(a.Reference,"PRD-2026-000005");
    }
    using (var sql = new SQLiteConnection(path)) { var next=Auto(); Run(sql,State(),true,false,Save(next)); Eq(next.Reference,"PRD-2026-000008"); }
    Console.WriteLine("PRODUCTION REGISTRY TESTS PASSED");
} finally { File.Delete(path); }
