using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text.Json;
using ManagerServer.Model;
using ManagerServer.Orm;
using ManagerServer.Query.GeneralLedger;

namespace ManagerServer
{
    // Offline probe for isolated accounting copies. It never accepts an HTTP request.
    internal static class MandiAccountingSnapshot
    {
        internal const string Profile = "manager-sqlite-protobuf-v1";
        private static string Row(FormattableString value) => value.ToString(CultureInfo.InvariantCulture);
        private static string Hash(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes ?? []));
        private static string[] Sort(IEnumerable<string> values) => values.OrderBy(x => x, StringComparer.Ordinal).ToArray();
        internal static FileStream Acquire(string directory)
        {
            var full = Path.TrimEndingDirectorySeparator(Path.GetFullPath(directory));
            var parent = Path.GetDirectoryName(full) ?? throw new IOException("Data directory has no parent");
            Directory.CreateDirectory(parent);
            return new FileStream(Path.Combine(parent, "." + Path.GetFileName(full) + ".mandi-writer.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
        }
        internal static void Copy(string source, string destination)
        {
            var src = Path.GetFullPath(source);
            var dst = Path.GetFullPath(destination);
            if (Directory.Exists(dst) || File.Exists(dst) || dst.StartsWith(Path.TrimEndingDirectorySeparator(src) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new IOException("Unsafe snapshot destination");
            CopyTree(src, dst);
        }
        private static void CopyTree(string src, string dst)
        {
            if ((File.GetAttributes(src) & FileAttributes.ReparsePoint) != 0) throw new IOException("Linked data directory");
            Directory.CreateDirectory(dst);
            foreach (var file in Directory.EnumerateFiles(src))
            {
                if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) throw new IOException("Linked data file");
                File.Copy(file, Path.Combine(dst, Path.GetFileName(file)), false);
            }
            foreach (var dir in Directory.EnumerateDirectories(src)) CopyTree(dir, Path.Combine(dst, Path.GetFileName(dir)));
        }
        internal static void Export(string root, string output)
        {
            var result = new List<object>();
            foreach (var id in ApplicationData.Instance.Businesses.GetAll().OrderBy(x => x, StringComparer.Ordinal))
            {
                var db = ApplicationData.Instance.Businesses.Get(id);
                if (db == null || db.Status != Database.DatabaseStatus.Ready) throw new IOException("Business not ready: " + id);
                using var sql = ApplicationData.Instance.Businesses.SQLiteConnection(id);
                if (sql.ExecuteScalar<string>("PRAGMA integrity_check") != "ok") throw new IOException("SQLite integrity failure: " + id);
                var schema = Sort(sql.QueryScalars<string>("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL").Append("user_version=" + sql.ExecuteScalar<int>("PRAGMA user_version")));
                var documents = Sort(sql.Table<ApplicationData.Object>().ToArray().Select(x => Row($"{x.Key}|{x.ContentType}|{x.Timestamp}|{Hash(x.Content)}")));
                var audit = Sort(sql.Table<ApplicationData.Change>().ToArray().Select(x => Row($"{x.Key}|{x.Commit}|{x.Object}|{x.Timestamp}|{x.ContentTypeBefore}|{x.ContentTypeAfter}|{Hash(x.ContentBefore)}|{Hash(x.ContentAfter)}")));
                var gl = new GeneralLedger(id);
                var lines = gl.GetTransactions();
                var all = db.GetGeneralLedgerTransactions().GetAll().Values.SelectMany(x => x.GetLines()).ToArray();
                var ledger = Sort(lines.Select(x => Row($"{x.Transaction.Key}|{x.GeneralLedgerAccount.Key}|{x.Date.Ticks}|{x.InventoryItem?.Key}|{x.InventoryLocation?.Key}|{x.Customer?.Key}|{x.Supplier?.Key}|{x.Qty}|{x.BaseAmount}|{x.AccountAmount}")));
                if (lines.Sum(x => x.BaseAmount) != 0m) throw new IOException("Unbalanced ledger: " + id);
                var trialBalance = Sort(lines.GroupBy(x => x.GeneralLedgerAccount.Key).Select(g => Row($"{g.Key}|{g.Sum(x => x.BaseAmount)}")));
                var receivables = Sort(lines.Where(x => x.GeneralLedgerAccount.IsAccountsReceivable).GroupBy(x => x.Customer?.Key).Select(g => Row($"{g.Key}|{g.Sum(x => x.BaseAmount)}")));
                var payables = Sort(lines.Where(x => x.GeneralLedgerAccount.IsAccountsPayable).GroupBy(x => x.Supplier?.Key).Select(g => Row($"{g.Key}|{g.Sum(x => x.BaseAmount)}")));
                var profitAndLoss = Sort(lines.Where(x => x.ProfitAndLossAccount != null).GroupBy(x => x.GeneralLedgerAccount.Key).Select(g => Row($"{g.Key}|{g.Sum(x => x.BaseAmount)}")));
                var balanceSheet = Sort(lines.Where(x => x.BalanceSheetAccount != null).GroupBy(x => x.GeneralLedgerAccount.Key).Select(g => Row($"{g.Key}|{g.Sum(x => x.BaseAmount)}")));
                var agg = gl.GetAggregations();
                var inventory = Sort(db.OfType<InventoryItem>().Select(x => Row($"{x.Key}|owned|{agg.GetInventoryItemQtyOwned(x.Key, DateTime.MinValue, DateTime.MaxValue)}|{agg.GetInventoryItemAmount(x.Key, DateTime.MinValue, DateTime.MaxValue)}"))
                    .Concat(all.Where(x => x.InventoryItem != null && x.InventoryLocation != null && x.GeneralLedgerAccount.IsInventoryOnHand && (x.Transaction.IsGeneralLedgerTransaction() || x.Transaction is GoodsReceipt || x.Transaction is DeliveryNote || x.Transaction is InventoryTransfer)).GroupBy(x => (Item: x.InventoryItem.Key, Location: x.InventoryLocation.Key)).Select(g => Row($"{g.Key.Item}|warehouse|{g.Key.Location}|{g.Sum(x => x.QtyOnHand)}"))));
                result.Add(new { id, schema, documents, audit, ledger, trialBalance, receivables, payables, inventory, profitAndLoss, balanceSheet });
            }
            using var file = new FileStream(output, FileMode.CreateNew, FileAccess.Write, FileShare.None);
            JsonSerializer.Serialize(file, new { protocol = 1, schemaProfile = Profile, businesses = result });
            file.Flush(true);
        }
    }
}
