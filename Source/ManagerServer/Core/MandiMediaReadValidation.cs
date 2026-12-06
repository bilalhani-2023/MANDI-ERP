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

    // Only called with exact bytes validated successfully by the isolated worker.
    internal static void Remember(byte[] bytes,string type)
    {
        if (bytes==null || bytes.Length<24 || bytes.Length>MandiGalleryStorage.MaxBytes || type is not ("image/jpeg" or "image/png")) return;
        Store(Convert.ToHexString(SHA256.HashData(bytes)),type);
    }

    private static void Store(string key,string type)
    {
        lock (Gate)
        {
            if (Types.ContainsKey(key)) return;
            while (Types.Count >= Capacity) Types.Remove(Order.Dequeue());
            Types.Add(key,type); Order.Enqueue(key);
        }
    }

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
            Store(key,type);
            return type;
        }
        finally { Slots.Release(); }
    }
}
