using System;
using System.Collections.Generic;
using System.Linq;
using ManagerServer.Endpoints;
using ManagerServer.Model;
using ManagerServer.Query.GeneralLedger;

namespace ManagerServer
{
    // Company-level operational protection. Does not allocate reservations to warehouses,
    // modify native quantity reports, or post anything to the general ledger.
    internal static class MandiCommitmentGuard
    {
        private static bool IsInventory(GeneralLedgerTransaction line) =>
            line.InventoryItem != null && line.GeneralLedgerAccount.IsInventoryOnHand;

        internal static void Validate(Database business, ApplicationData.Action[] actions,
            GeneralLedgerTransaction[] original, GeneralLedgerTransaction[] proposed, HashSet<Guid> keys)
        {
            var affected = original.Where(x => keys.Contains(x.Transaction.Key)).Concat(proposed)
                .Where(IsInventory).Select(x => x.InventoryItem.Key).ToHashSet();
            if (affected.Count == 0) return;
            var oldOrders = business.OfType<SalesOrder>().Where(x => !x.Cancelled).ToDictionary(x => x.Key);
            var newOrders = oldOrders.Where(x => !keys.Contains(x.Key)).ToDictionary(x => x.Key, x => x.Value);
            foreach (var order in actions.OfType<ApplicationData.CreateOrUpdateAction>()
                .Select(x => x.Object).OfType<SalesOrder>().Where(x => !x.Cancelled))
                newOrders[order.Key] = order;

            var before = original.Where(x => IsInventory(x) && affected.Contains(x.InventoryItem.Key)).ToArray();
            var after = before.Where(x => !keys.Contains(x.Transaction.Key))
                .Concat(proposed.Where(IsInventory)).ToArray();
            var oldGroups = before.ToLookup(x => x.InventoryItem.Key);
            var newGroups = after.ToLookup(x => x.InventoryItem.Key);
            foreach (var item in affected)
            {
                var oldDays = Project(oldGroups[item], oldOrders);
                var newDays = Project(newGroups[item], newOrders);
                decimal oldAvailable = 0m, newAvailable = 0m;
                foreach (var day in oldDays.Keys.Concat(newDays.Keys).Distinct().Order())
                {
                    if (oldDays.TryGetValue(day, out var oldValue)) oldAvailable = oldValue;
                    if (newDays.TryGetValue(day, out var newValue)) newAvailable = newValue;
                    if (newAvailable < 0m && newAvailable < oldAvailable)
                    {
                        var name = newGroups[item].Concat(oldGroups[item]).First().InventoryItem.NameWithCode;
                        throw new BadRequestException($"الالتزامات المخزنية تتجاوز المتاح: {name}\nإجمالي الشركة — لا يمثل مخزناً محدداً\nالتاريخ: {day:yyyy-MM-dd}\nالمتاح قبل التعديل: {oldAvailable}\nالمتاح بعد التعديل: {newAvailable}\nلم تحفظ العملية.");
                    }
                }
            }
        }

        // Reservation per native sales order: ordered - max(invoiced, delivered), floored at zero.
        // Pending deliveries are floored per customer so an excess delivery to one customer
        // cannot make stock allocated to another customer available. This is a stricter operational
        // projection, distinct from the native company-wide Qty Available column.
        private static Dictionary<DateTime, decimal> Project(IEnumerable<GeneralLedgerTransaction> lines,
            IReadOnlyDictionary<Guid, SalesOrder> activeOrders)
        {
            var result = new Dictionary<DateTime, decimal>();
            var pending = new Dictionary<Guid, decimal>();
            var orders = new Dictionary<Guid, (decimal Ordered, decimal Invoiced, decimal Delivered)>();
            decimal physical = 0m, toDeliver = 0m, reserved = 0m;
            foreach (var day in lines.GroupBy(x => x.Date.Date).OrderBy(x => x.Key))
            {
                foreach (var line in day)
                {
                    if (MandiInventoryGuard.IsPhysicalDocument(line.Transaction)) physical += line.QtyOnHand;
                    if (line.Customer != null && line.QtyToDeliver != 0m)
                    {
                        var customer = line.Customer.Key;
                        var old = pending.GetValueOrDefault(customer);
                        var next = old + line.QtyToDeliver;
                        pending[customer] = next;
                        toDeliver += Math.Max(0m, next) - Math.Max(0m, old);
                    }
                    Guid? orderKey = line.Transaction switch
                    {
                        SalesOrder order => order.Key,
                        SalesInvoice invoice => invoice.SalesOrder,
                        DeliveryNote delivery => delivery.SalesOrder,
                        _ => null
                    };
                    if (!orderKey.HasValue || !activeOrders.TryGetValue(orderKey.Value, out var activeOrder)) continue;
                    // Do not let a document linked to a different customer's order consume its reservation.
                    if (line.Transaction is SalesInvoice invoiceLine && invoiceLine.Customer != activeOrder.Customer) continue;
                    if (line.Transaction is DeliveryNote deliveryLine && deliveryLine.Customer != activeOrder.Customer) continue;
                    var previous = orders.GetValueOrDefault(orderKey.Value);
                    var current = (Ordered: previous.Ordered + line.QtyOrdered,
                        Invoiced: previous.Invoiced + line.QtyInvoiced,
                        Delivered: previous.Delivered + line.QtyDelivered);
                    orders[orderKey.Value] = current;
                    reserved += Math.Max(0m, current.Ordered - Math.Max(current.Invoiced, current.Delivered))
                        - Math.Max(0m, previous.Ordered - Math.Max(previous.Invoiced, previous.Delivered));
                }
                result[day.Key] = physical - toDeliver - reserved;
            }
            return result;
        }
    }
}
