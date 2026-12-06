using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ManagerServer;

internal static class MandiLiveStatus
{
    private static bool Sha(string value) => value != null && Regex.IsMatch(value, "^[0-9a-f]{40}$");
    private static string Read(string path, int limit)
    {
        var file = new FileInfo(path);
        return file.Exists && file.Length <= limit ? File.ReadAllText(path) : "";
    }
    private static string Field(JsonElement obj, string name) =>
        obj.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : "";
    private static bool Present(JsonElement obj, string name) =>
        obj.TryGetProperty(name, out var value) && value.ValueKind is not (JsonValueKind.Null or JsonValueKind.False or JsonValueKind.Undefined) &&
        (value.ValueKind != JsonValueKind.String || !string.IsNullOrWhiteSpace(value.GetString()));
    internal static string Render()
    {
        if (!MandiDevelopmentMode.Enabled) return "";
        bool ar = Globalization.Strings.CurrentLanguage.Value == "ar";
        string T(string en, string arabic) => ar ? arabic : en;
        string unknown = T("Not verified", "غير متحقق");
        var output = new StringBuilder();
        void Row(string label, string value) => output.Append("<div><strong>").Append(HtmlEncoder.Default.Encode(label)).Append(": </strong>").Append(HtmlEncoder.Default.Encode(value ?? unknown)).Append("</div>");
        output.Append("<details class=\"print:hidden border border-[var(--border)] bg-[var(--muted)] px-4 py-2 text-sm\"><summary class=\"cursor-pointer font-semibold\">MANDI Live Development</summary>");
        try
        {
            var root = MandiDevelopmentMode.Root;
            bool local = Environment.GetEnvironmentVariable("MANDI_DEV_LOCAL") == "1";
            var state = Path.Combine(root, ".git", local ? "mandi-local" : "mandi-live");
            Row(T("Development environment", "بيئة التطوير"), local ? T("Local synthetic — not preview acceptance", "محلية اصطناعية — ليست اعتماد المعاينة") : T("Private preview", "المعاينة الخاصة"));
            var running = MandiDevelopmentMode.BuildCommit;
            var latest = Read(Path.Combine(state, "latest.txt"), 128).Trim();
            var status = Read(Path.Combine(state, "status.txt"), 1024).Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var sync = status.Length > 1 ? status[1] : unknown;
            var active = status.FirstOrDefault(x => x.StartsWith("active="))?.Substring(7);
            Row(T("Latest fetched commit", "آخر التزام تمت مزامنته من المستودع"), Sha(latest) ? latest : unknown);
            Row(T("Actual running binary", "الإصدار التنفيذي العامل فعلياً"), Sha(running) ? running : unknown);
            Row(T("Active checkout", "نسخة ملفات التطبيق"), Sha(active) ? active : unknown);
            Row(T("Synchronization", "المزامنة"), sync);
            Row(T("Build / startup", "البناء والتشغيل"), sync == "running" || sync == "recovered" ? T("Server started", "تم تشغيل الخادم") : sync);
            using var register = JsonDocument.Parse(Read(Path.Combine(root, "docs", "audit", "feature-register.json"), 8000000));
            var gate = Field(register.RootElement, "activeGate");
            Row(T("Current task", "المهمة الحالية"), gate + " — " + Field(register.RootElement, "activeScope"));
            var features = register.RootElement.GetProperty("features").EnumerateArray().ToArray();
            var current = features.FirstOrDefault(x => Field(x, "id") == gate);
            bool gateVerified = current.ValueKind == JsonValueKind.Object && Field(current, "liveCommit") == running &&
                (Field(current, "status") is "live-verified" or "approved") && Present(current, "independentApproval");
            bool owner = current.ValueKind == JsonValueKind.Object && Present(current, "ownerApproval") && Field(current, "liveCommit") == running;
            Row(T("Owner acceptance", "اعتماد المالك"), owner ? T("Recorded for running commit", "مسجل للالتزام العامل") : T("Not recorded for running commit", "غير مسجل للالتزام العامل"));
            var available = features.Where(x => Sha(running) && Field(x, "liveCommit") == running && (Field(x, "status") is "live-verified" or "approved")).Select(x => Field(x, "id") + ": " + Field(x, "requirement")).ToArray();
            Row(T("Newly available features", "المزايا المتاحة المثبتة"), available.Length == 0 ? unknown : string.Join(" | ", available));
            if (current.ValueKind == JsonValueKind.Object && current.TryGetProperty("remaining", out var remaining) && remaining.ValueKind == JsonValueKind.Array)
                Row(T("Remaining blockers", "العوائق المتبقية"), string.Join(" | ", remaining.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString())));
            bool testsOk = false;
            try
            {
                using var tests = JsonDocument.Parse(Read(Path.Combine(state, "tests.json"), 512000));
                var runs = tests.RootElement.GetProperty("workflow_runs").EnumerateArray().Where(x => Sha(latest) && Field(x, "head_sha") == latest).ToArray();
                string[] required = ["Inventory traceability structure", "Inventory UI integration candidate", "Inventory browser verification (synthetic loopback)", "P0 media independent regression (synthetic only)"];
                testsOk = required.All(name => runs.FirstOrDefault(x => Field(x, "name") == name) is var run && run.ValueKind == JsonValueKind.Object && Field(run, "status") == "completed" && Field(run, "conclusion") == "success");
                Row(T("CI tests (latest fetched commit)", "الاختبارات للالتزام الأخير"), runs.Length == 0 ? unknown : string.Join(" | ", runs.Select(x => Field(x, "name") + ": " + Field(x, "status") + " " + Field(x, "conclusion"))));
            }
            catch (Exception ex) when (ex is IOException or JsonException or InvalidOperationException or UnauthorizedAccessException or System.Collections.Generic.KeyNotFoundException)
            { Row(T("CI tests", "الاختبارات"), unknown); }
            var admitted = Read(Path.Combine(state, "accepted.txt"), 128).Trim();
            bool ready = !local && Sha(running) && running == latest && running == active && running == admitted && sync == "running" && testsOk && gateVerified;
            Row(T("Testing readiness", "جاهزية التجربة"), ready ? T("Ready for testing — Press F5", "جاهز للتجربة — اضغط F5") : T("Not ready — verification incomplete", "غير جاهز — التحقق غير مكتمل"));
        }
        catch (Exception ex) when (ex is IOException or JsonException or InvalidOperationException or UnauthorizedAccessException or ArgumentException or System.Collections.Generic.KeyNotFoundException)
        { Row(T("Evidence", "الأدلة"), unknown); }
        return output.Append("</details>").ToString();
    }
}
