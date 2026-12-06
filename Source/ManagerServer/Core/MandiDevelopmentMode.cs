using System.IO;
using System.Linq;

namespace ManagerServer
{
    internal static class MandiDevelopmentMode
    {
        internal static bool Enabled
        {
            get
            {
#if DEBUG
                return Environment.GetEnvironmentVariable("MANDI_DEV_MODE") == "1";
#else
                return false;
#endif
            }
        }

        internal static string BuildCommit => typeof(MandiDevelopmentMode).Assembly
            .GetCustomAttributes(typeof(System.Reflection.AssemblyMetadataAttribute), false)
            .Cast<System.Reflection.AssemblyMetadataAttribute>()
            .SingleOrDefault(a => a.Key == "MandiBuildCommit")?.Value;

        internal static string Root => Environment.GetEnvironmentVariable("MANDI_DEV_ROOT");
        internal static string AssetRoot => Path.Combine(Root, "Source", "ManagerServer", "wwwroot");

        internal static void Validate(string[] args)
        {
            if (!Enabled) return;
            if (string.IsNullOrEmpty(BuildCommit) || !System.Text.RegularExpressions.Regex.IsMatch(BuildCommit, "^[0-9a-f]{40}$") || BuildCommit != Environment.GetEnvironmentVariable("MANDI_RUNNING_COMMIT"))
                throw new InvalidOperationException("Development build identity is missing or does not match the approved commit.");
            if (string.IsNullOrWhiteSpace(Root) || args.Length != 4 || args.Count(x => x == "--path") != 1 || args.Count(x => x == "--urls") != 1)
                throw new InvalidOperationException("Development requires an explicit isolated data path and loopback URL.");
            var local = Environment.GetEnvironmentVariable("MANDI_DEV_LOCAL") == "1";
            var expected = Path.GetFullPath(Path.Combine(Root, "Data", local ? "LocalDevelopment" : "Development"));
            var actual = Path.GetFullPath(DirectoryResolver.Resolve());
            var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
            var url = args[Array.IndexOf(args, "--urls") + 1];
            if (!string.Equals(expected, actual, comparison) || url != "http://127.0.0.1:15994" || !File.Exists(Path.Combine(expected, ".mandi-development")) || !Directory.Exists(AssetRoot) ||
                (local && File.ReadAllText(Path.Combine(expected, ".mandi-development")).Trim() != "synthetic-local-only"))
                throw new InvalidOperationException("Development mode refused: incorrect data directory, marker, assets or URL.");
        }

        internal static bool IsEditableAsset(string path) => path == "/resources/select2vue/select2vue.js"
            || path == "/resources/custom/mandi-design-system.css"
            || path == "/resources/custom/mandi-catalog-v068.css"
            || path == "/resources/custom/mandi-catalog-v068.js";
    }
}
