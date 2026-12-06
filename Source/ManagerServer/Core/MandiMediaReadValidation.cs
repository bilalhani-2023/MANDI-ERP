using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Threading;

namespace ManagerServer;

internal static class MandiMediaReadValidation
{
    private const int Capacity = 2048;
    private static readonly object Gate = new();
    private static readonly Dictionary<string,string> Types = new(StringComparer.Ordinal);
    private static readonly Queue<string> Order = new();
    private static readonly SemaphoreSlim Slots = new(2,2);

    // Exact content identity, not a user-controlled timestamp. No image bytes retained.
    // Call only after native company/item permission checks.
    internal sealed class BusyException : Exception { }

    internal static string GetType(byte[] bytes)
    {
        if (bytes == null || bytes.Length < 24 || bytes.Length > MandiGalleryStorage.MaxBytes) return null;
        var key = Convert.ToHexString(SHA256.HashData(bytes));
        lock (Gate) if (Types.TryGetValue(key,out var cached)) return cached;
        if (!Slots.Wait(0)) throw new BusyException();
        try
        {
            lock (Gate) if (Types.TryGetValue(key,out var cached)) return cached;
            string type;
            try { type = MandiMediaWorker.Run(bytes,false).Type; }
            catch (MandiGalleryStorage.MediaBusyException) { throw new BusyException(); }
            lock (Gate)
            {
                if (!Types.ContainsKey(key))
                {
                    while (Types.Count >= Capacity) Types.Remove(Order.Dequeue());
                    Types.Add(key,type); Order.Enqueue(key);
                }
            }
            return type;
        }
        finally { Slots.Release(); }
    }
}
