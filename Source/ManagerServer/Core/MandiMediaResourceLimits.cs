using System;
using System.IO;
using System.Runtime.InteropServices;

namespace ManagerServer;

// Linux process-wide kernel limits, installed before reading any untrusted image bytes.
// RLIMIT_CPU counts CPU time across threads; RLIMIT_AS is deliberately not used because
// the CLR reserves large virtual address regions unrelated to physical memory consumption.
internal static class MandiMediaResourceLimits
{
    [StructLayout(LayoutKind.Sequential)]
    private struct Limit { public ulong Current; public ulong Maximum; }
    [DllImport("libc", SetLastError=true)]
    private static extern int setrlimit(int resource, ref Limit limit);

    internal static void Apply()
    {
        if (!OperatingSystem.IsLinux()) return; // Windows containment remains an explicit acceptance blocker.
        // Kernel hard CPU budget, independent of the existing 13-second wall timeout.
        Set(0, 10, 11); // RLIMIT_CPU
        // Disable core dumps containing image data and constrain new file descriptors.
        Set(4, 0, 0);  // RLIMIT_CORE
        Set(7, 128, 128); // RLIMIT_NOFILE
    }

    private static void Set(int resource, ulong soft, ulong hard)
    {
        var limit = new Limit { Current=soft, Maximum=hard };
        if (setrlimit(resource, ref limit)!=0)
            throw new IOException("Media worker kernel resource limit unavailable");
    }
}
