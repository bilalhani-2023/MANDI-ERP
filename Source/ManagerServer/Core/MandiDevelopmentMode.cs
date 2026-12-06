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

        internal static string Root => Environment.GetEnvironmentVariable("MANDI_DEV_ROOT");
        internal static string AssetRoot => Path.Combine(Root, "Source", "ManagerServer", "wwwroot");

        internal static void Validate(string[] args)
        {
            if (!Enabled) return;
            if (string.IsNullOrWhiteSpace(Root) || args.Length != 4 || args.Count(x => x == "--path") != 1 || args.Count(x => x == "--urls") != 1)
                throw new InvalidOperationException("Development requires an explicit isolated data path and loopback URL.");
            var expected = Path.GetFullPath(Path.Combine(Root, "Data", "Development"));
            var actual = Path.GetFullPath(DirectoryResolver.Resolve());
            var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
            var url = args[Array.IndexOf(args, "--urls") + 1];
            if (!string.Equals(expected, actual, comparison) || url != "http://127.0.0.1:15994" || !File.Exists(Path.Combine(expected, ".mandi-development")) || !Directory.Exists(AssetRoot))
                throw new InvalidOperationException("Development mode refused: incorrect data directory, marker, assets or URL.");
        }

        internal static bool IsEditableAsset(string path) => path == "/resources/select2vue/select2vue.js"
            || path == "/resources/custom/mandi-design-system.css"
            || path == "/resources/custom/mandi-catalog-v068.css"
            || path == "/resources/custom/mandi-catalog-v068.js";
    }
}
