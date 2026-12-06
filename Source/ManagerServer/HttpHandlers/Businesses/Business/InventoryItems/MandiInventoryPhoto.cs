using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using ManagerServer.Model;
using ManagerServer.Endpoints;

namespace ManagerServer.HttpHandlers.Businesses.Business.InventoryItems;

[ProtoContract]
internal sealed class MandiInventoryPhoto : BusinessHandler
{
    [ProtoMember(1)] public Guid Item;
    [ProtoMember(2)] public Guid Photo;
    [ProtoMember(3)] public bool Thumbnail;

    private bool Allowed(bool update)
    {
        if (!ApplicationData.Businesses.Exists(Business)) return false;
        var p = GetCurrentUserPermissions(Business);
        return p.CanView(typeof(InventoryItemView).Namespace) && (!update || p.CanUpdate(typeof(InventoryItemView).Namespace));
    }

    public override async Task Get()
    {
        if (!Allowed(false)) { Response.StatusCode = 403; return; }
        var photo = ApplicationData.Businesses.GetMandiItemPhoto(Business, Item, Photo, Thumbnail);
        if (photo == null) { Response.StatusCode = 404; return; }
        // Legacy primary images may have been uploaded with a non-image content type.
        var content = photo.Content;
        string type;
        try { type = MandiMediaReadValidation.GetType(content); }
        catch (MandiMediaReadValidation.BusyException) { Response.StatusCode = 503; Response.Headers["Retry-After"] = "2"; return; }
        if (type == null) { Response.StatusCode = 415; return; }
        Response.Headers["Cache-Control"] = "private, no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.ContentType = type;
        await Response.Body.WriteAsync(content, 0, content.Length);
    }

    // The private Codespaces proxy rewrites Host and Scheme to loopback HTTP.
    // Only the explicitly approved preview origin is accepted; never trust arbitrary forwarded headers.
    internal static bool IsAllowedOrigin(string origin, string expected, bool development, bool loopback)
    {
        if (string.IsNullOrEmpty(origin)) return false;
        if (string.Equals(origin, expected, StringComparison.OrdinalIgnoreCase)) return true;
#if DEBUG
        return development && loopback &&
            (string.Equals(expected, "http://localhost:15994", StringComparison.OrdinalIgnoreCase) ||
             string.Equals(expected, "http://127.0.0.1:15994", StringComparison.OrdinalIgnoreCase)) &&
            string.Equals(origin, "https://urban-waddle-r4xv9vx444q7h54q6-15994.app.github.dev", StringComparison.OrdinalIgnoreCase);
#else
        return false;
#endif
    }

    private static readonly System.Threading.SemaphoreSlim UploadSlots = new(2,2);

    public override async Task Post()
    {
        if (!Allowed(true)) { Response.StatusCode = 403; return; }
        // Native browser form submission must originate on this application. No permissive CORS.
        var origin = Request.Headers["Origin"].ToString();
        var expected = Request.Scheme + "://" + Request.Host.Value;
        if (!IsAllowedOrigin(origin, expected, MandiDevelopmentMode.Enabled, System.Net.IPAddress.IsLoopback(Request.HttpContext.Connection.RemoteIpAddress ?? System.Net.IPAddress.None))) { Response.StatusCode = 403; return; }
        if (!Request.HasFormContentType || !Request.ContentLength.HasValue || Request.ContentLength.Value > MandiGalleryStorage.MaxBatchBytes + 65536)
        { Response.StatusCode = 413; return; }
        // Bound admission before reading multipart bodies; do not queue image buffers.
        if (!await UploadSlots.WaitAsync(0, Request.HttpContext.RequestAborted))
        { Response.StatusCode = 429; Response.Headers["Retry-After"] = "3"; await Response.WriteAsync(ManagerServer.Globalization.Strings.MandiImageBusy); return; }
        var timer = System.Diagnostics.Stopwatch.StartNew();
        var phase = "read-body";
        using var readDeadline = System.Threading.CancellationTokenSource.CreateLinkedTokenSource(Request.HttpContext.RequestAborted);
        readDeadline.CancelAfter(TimeSpan.FromSeconds(30));
        void Trace(string stage) {
            if (MandiDevelopmentMode.Enabled)
                Console.Error.WriteLine($"[MANDI-MEDIA] stage={stage} elapsed_ms={timer.ElapsedMilliseconds} managed_bytes={GC.GetTotalMemory(false)}");
        }
        try
        {
        Trace(phase);
        var form = await Request.ReadFormAsync(readDeadline.Token);
        var action = form["action"].ToString();
        var images = new List<byte[]>();
        if (action == "add")
        {
            if (form.Files.Count < 1 || form.Files.Count > MandiGalleryStorage.MaxBatch || form.Files.Any(f => f.Name != "photo" || f.Length <= 0 || f.Length > MandiGalleryStorage.MaxBytes) || form.Files.Sum(f => f.Length) > MandiGalleryStorage.MaxBatchBytes)
                throw new BadRequestException(ManagerServer.Globalization.Strings.MandiFourImagesSize);
            foreach (var file in form.Files) {
                var bytes = new byte[checked((int)file.Length)];
                using var stream = file.OpenReadStream();
                await stream.ReadExactlyAsync(bytes, readDeadline.Token);
                images.Add(bytes);
            }
        } else if (form.Files.Count != 0) throw new BadRequestException(ManagerServer.Globalization.Strings.MandiInvalidImageOperation);
        readDeadline.Token.ThrowIfCancellationRequested();
        readDeadline.CancelAfter(System.Threading.Timeout.InfiniteTimeSpan);
        phase = "prepare-and-commit"; Trace(phase);
        ApplicationData.Businesses.ChangeMandiItemPhotos(Business, Item, action, Photo, images.ToArray(), GetUserName());
        phase = "committed"; Trace(phase);
        Response.Redirect(new InventoryItemView { Business = Business, Key = Item, Referrer = new InventoryItems { Business = Business }.ToUrl() }.ToUrl());
        }
        catch (Exception ex) when (ex is MandiImageValidation.JpegBusyException or MandiGalleryStorage.MediaBusyException)
        {
            Response.StatusCode = 429;
            Response.Headers["Retry-After"] = "3";
            await Response.WriteAsync(ManagerServer.Globalization.Strings.MandiImageBusy);
        }
        catch (BadRequestException)
        {
            Console.Error.WriteLine("[MANDI-MEDIA] rejected gallery operation");
            throw;
        }
        catch (OperationCanceledException) when (Request.HttpContext.RequestAborted.IsCancellationRequested)
        {
            Console.Error.WriteLine("[MANDI-MEDIA] upload cancelled");
        }
        catch (OperationCanceledException) when (readDeadline.IsCancellationRequested)
        {
            if (!Response.HasStarted) Response.StatusCode = 408;
            Trace("body-timeout");
        }
        catch (Exception ex) when (ex is IOException || ex is InvalidDataException)
        {
            Console.Error.WriteLine("[MANDI-MEDIA] upload I/O failure: " + ex.GetType().Name);
            if (!Response.HasStarted) { Response.StatusCode = 400; await Response.WriteAsync(ManagerServer.Globalization.Strings.MandiImageReadFailure); }
        }
        finally { Trace("finished-" + phase); UploadSlots.Release(); }
    }
}
