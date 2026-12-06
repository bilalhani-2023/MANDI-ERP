using ManagerServer.Model;
using ManagerServer.Helpers;

namespace ManagerServer.HttpHandlers.Businesses.Business.InventoryItems
{
    internal sealed partial class InventoryItems
    {
        // Presentation only. All quantities, URLs and permission-filtered actions are supplied by the native page.
        private void RenderMandiCard(InventoryItem item, string category, string health, string status,
            string imageUrl, string timestamp, System.Tuple<decimal, BusinessTemplate> physical,
            System.Tuple<decimal, BusinessTemplate> owned, System.Tuple<decimal, BusinessTemplate> reserved, decimal available, BusinessTemplate view, BusinessTemplate edit)
        {
            string E(string value) => System.Net.WebUtility.HtmlEncode(value ?? string.Empty);
            string Q(decimal value) => E(value.TrimTrailingZeroes().ToString());
            var name = item.ItemName ?? item.GetName();
            Write("<article data-mandi-card data-search='" + E(name + " " + item.ItemCode + " " + item.UnitName + " " + category) + "' data-category='" + E(category) + "' data-status='" + status + "' class='mc-card'>");
            if (timestamp != null)
                Write("<div class='mc-photo'><img loading='lazy' decoding='async' width='160' height='96' alt='" + E(name) + "' data-mandi-src='" + E(imageUrl + "&Image=" + item.Key + "&Timestamp=" + timestamp + "&MandiThumbnail=1") + "'><small class='mc-image-fallback' hidden>" + ManagerServer.Globalization.Strings.MandiCatalogText34 + "</small></div>");
            else Write("<div class='mc-photo mc-placeholder'><span aria-hidden='true'>—</span><small>" + ManagerServer.Globalization.Strings.MandiCatalogText17 + "</small></div>");
            Write("<div class='mc-body'><strong dir='auto' class='mc-name' title='" + E(name) + "'>" + E(name) + "</strong><div class='mc-meta'><bdi>" + E(item.ItemCode ?? "—") + "</bdi><bdi>" + E(item.UnitName ?? "—") + "</bdi><bdi>" + E(category) + "</bdi></div>");
            var state = health switch
            {
                "negative" => ManagerServer.Globalization.Strings.MandiCatalogText16,
                "inactive" => ManagerServer.Globalization.Strings.MandiCatalogText18,
                "out" => ManagerServer.Globalization.Strings.MandiCatalogText35,
                "low" => ManagerServer.Globalization.Strings.MandiCatalogText15,
                _ => ManagerServer.Globalization.Strings.MandiCatalogText13
            };
            if (item.Inactive && health == "negative") state += ManagerServer.Globalization.Strings.MandiCatalogText36;
            var stateClass = health switch { "negative" => "mc-negative", "inactive" => "mc-inactive", "out" => "mc-out", _ => "mc-ok" };
            Write("<span class='mc-state observer:blur-sm observer:hover:blur-none " + stateClass + "'>" + state + "</span>");
            Write("<div class='mc-available observer:blur-sm observer:hover:blur-none'><small>" + ManagerServer.Globalization.Strings.MandiCatalogText37 + "</small><b dir='ltr'" + (available < 0 ? " class='mc-negative-value'" : "") + ">" + Q(available) + "</b></div>");
            Write("<div class='mc-stock observer:blur-sm observer:hover:blur-none'><a href='" + E(physical.Item2.ToUrl()) + "'>" + ManagerServer.Globalization.Strings.MandiCatalogText38 + "</a><b dir='ltr'" + (physical.Item1 < 0 ? " class='mc-negative-value'" : "") + ">" + Q(physical.Item1) + "</b></div>");
            Write("<div class='mc-stock observer:blur-sm observer:hover:blur-none'><a href='" + E(owned.Item2.ToUrl()) + "'>" + ManagerServer.Globalization.Strings.MandiCatalogText39 + "</a><b dir='ltr'" + (owned.Item1 < 0 ? " class='mc-negative-value'" : "") + ">" + Q(owned.Item1) + "</b></div>");
            Write("<div class='mc-stock mc-reserved observer:blur-sm observer:hover:blur-none'><a href='" + E(reserved.Item2.ToUrl()) + "'>" + E(ManagerServer.Globalization.Strings.MandiCatalogReserved) + "</a><b dir='ltr'>" + Q(reserved.Item1) + "</b></div>");
            // Read-only reorder threshold from the native item configuration, not a purchase suggestion.
            var desired = item.GetQtyDesired();
            if (health == "low" && desired.HasValue)
                Write("<div class='mc-reorder observer:blur-sm observer:hover:blur-none'><small>" + ManagerServer.Globalization.Strings.MandiCatalogText40 + "</small><b dir='ltr'>" + Q(desired.Value) + "</b><span>" + E(item.UnitName ?? "") + "</span></div>");
            Write("<div class='mc-actions'>");
            if (view != null) Write("<button type='button' class='mc-detail-trigger' onclick='mandiCatalogOpenDetails(this)'>" + ManagerServer.Globalization.Strings.MandiCatalogText41 + "</button><a href='" + E(view.ToUrl()) + "'>" + ManagerServer.Globalization.Strings.MandiCatalogText42 + "</a>");
            if (edit != null) Write("<a href='" + E(edit.ToUrl()) + "'>" + ManagerServer.Globalization.Strings.MandiCatalogText43 + "</a>");
            Write("</div></div></article>");
        }
    }
}
