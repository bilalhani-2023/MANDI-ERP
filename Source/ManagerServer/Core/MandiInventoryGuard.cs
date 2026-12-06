using System;
using System.Linq;
using System.Collections.Generic;
using ManagerServer.Model;
using ManagerServer.Query.GeneralLedger;
using ManagerServer.Endpoints;

namespace ManagerServer
{
    internal static class MandiInventoryGuard
    {
        internal static bool IsPhysicalDocument(Transaction transaction) =>
            transaction.IsGeneralLedgerTransaction() || transaction is GoodsReceipt ||
            transaction is DeliveryNote || transaction is InventoryTransfer;

        internal static IEnumerable<GeneralLedgerTransaction> Physical(
            IEnumerable<GeneralLedgerTransaction> lines)
            => lines.Where(x => x.InventoryItem != null &&
                x.GeneralLedgerAccount.IsInventoryOnHand && IsPhysicalDocument(x.Transaction) && x.QtyOnHand != 0m);

        internal static void Validate(string entityId, Database business,
            ApplicationData.Action[] actions)
        {
            var changed = actions.OfType<ApplicationData.CreateOrUpdateAction>()
                .Select(x => x.Object).OfType<Transaction>().ToArray();
            // Give each new transaction its persisted identity before projecting the batch.
            // A repeated object or update/delete of the same transaction in one batch would
            // otherwise be counted twice by the projection but written only once by SQLite.
            foreach (var transaction in changed)
                if (transaction.Key == Guid.Empty) transaction.Key = Guid.CreateVersion7();
            var duplicateKeys = actions.Where(x => x.Key != Guid.Empty).GroupBy(x => x.Key)
                .Where(g => g.Count() > 1 && (g.Any(x => x is ApplicationData.CreateOrUpdateAction a && a.Object is Transaction)
                    || business.SingleOrDefault(g.Key) is Transaction));
            if (duplicateKeys.Any())
                throw new BadRequestException(ManagerServer.Globalization.Strings.MandiDuplicateDocument);
            var keys = actions.Select(x => x.Key).ToHashSet();
            if (changed.Length == 0 && !keys.Any(k => business.SingleOrDefault(k) is Transaction))
                return;

            var allOriginal = business.GetGeneralLedgerTransactions().GetAll().Values
                .SelectMany(x => x.GetLines()).ToArray();
            var original = allOriginal.Where(x => IsPhysicalDocument(x.Transaction)).ToArray();
            var proposed = changed.SelectMany(x =>
                x.CreateGeneralLedgerTransactions(business) ?? Array.Empty<GeneralLedgerTransaction>()).ToArray();

            // Match the QtyOwned aggregation used by the Inventory Items screen.
            var ownedBefore = original.Where(IsOwned).ToArray();
            var ownedAdded = proposed.Where(IsOwned).ToArray();
            Check(ownedBefore, ownedAdded, keys, x => x.Qty ?? 0m, false, ManagerServer.Globalization.Strings.MandiOwnedQuantity);
            Check(Physical(original).ToArray(), Physical(proposed).ToArray(), keys,
                x => x.QtyOnHand, true, ManagerServer.Globalization.Strings.MandiWarehouseQuantity);
            // Additional company-wide commitment protection; not a warehouse allocation.
            MandiCommitmentGuard.Validate(business, actions, allOriginal, proposed, keys);
        }

        // Match the original ledger plus physical-only documents, using one cache snapshot.
        internal static GeneralLedgerTransaction[] ExistingLines(Database business) =>
            business.GetGeneralLedgerTransactions().GetAll().Values.SelectMany(x => x.GetLines())
                .Where(x => IsPhysicalDocument(x.Transaction)).ToArray();

        private static bool IsOwned(GeneralLedgerTransaction x) =>
            x.InventoryItem != null && x.BalanceSheetAccount?.IsInventoryOnHand == true &&
            x.Transaction.IsGeneralLedgerTransaction() && (x.Qty ?? 0m) != 0m;

        private static void Check(GeneralLedgerTransaction[] before,
            GeneralLedgerTransaction[] additions, HashSet<Guid> keys,
            Func<GeneralLedgerTransaction, decimal> quantity, bool byLocation, string label)
        {
            // Group once rather than repeatedly scanning the complete ledger per affected item/day.
            (Guid Item, Guid? Location) KeyOf(GeneralLedgerTransaction x) =>
                (x.InventoryItem.Key, byLocation ? x.InventoryLocation?.Key : null);
            var affected = before.Where(x => keys.Contains(x.Transaction.Key)).Concat(additions)
                .Select(KeyOf).ToHashSet();
            var oldGroups = before.Where(x => affected.Contains(KeyOf(x))).ToLookup(KeyOf);
            var newGroups = before.Where(x => !keys.Contains(x.Transaction.Key) && affected.Contains(KeyOf(x)))
                .Concat(additions).ToLookup(KeyOf);
            foreach (var key in affected)
            {
                var oldLines = oldGroups[key];
                var newLines = newGroups[key];
                var oldDays = oldLines.GroupBy(x => x.Date.Date).ToDictionary(g => g.Key, g => g.Sum(quantity));
                var newDays = newLines.GroupBy(x => x.Date.Date).ToDictionary(g => g.Key, g => g.Sum(quantity));
                decimal oldBalance = 0m, newBalance = 0m;
                foreach (var day in oldDays.Keys.Concat(newDays.Keys).Distinct().Order())
                {
                    oldBalance += oldDays.GetValueOrDefault(day);
                    newBalance += newDays.GetValueOrDefault(day);
                    if (newBalance < 0m && newBalance < oldBalance)
                    {
                        var line = newLines.Concat(oldLines).First();
                        var location = byLocation ? (line.InventoryLocation?.Name ?? ManagerServer.Globalization.Strings.MandiNoLocation) : ManagerServer.Globalization.Strings.MandiCompanyTotal;
                        throw new BadRequestException(
                            string.Format(System.Globalization.CultureInfo.CurrentCulture, ManagerServer.Globalization.Strings.MandiNegativeStockMessage, line.InventoryItem.NameWithCode, location, label, day, oldBalance, newBalance, -newBalance));
                    }
                }
            }
        }
    }
}
