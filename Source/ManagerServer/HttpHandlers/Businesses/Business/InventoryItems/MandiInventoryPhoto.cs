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
        var type = MandiGalleryStorage.ImageType(content);
        if (type == null) { Response.StatusCode = 415; return; }
        Response.Headers["Cache-Control"] = "private, no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.ContentType = type;
        await Response.Body.WriteAsync(content, 0, content.Length);
    }

    public override async Task Post()
    {
        if (!Allowed(true)) { Response.StatusCode = 403; return; }
        // Native browser form submission must originate on this application. No permissive CORS.
        var origin = Request.Headers["Origin"].ToString();
        var expected = Request.Scheme + "://" + Request.Host.Value;
        if (!string.Equals(origin, expected, StringComparison.OrdinalIgnoreCase)) { Response.StatusCode = 403; return; }
        if (!Request.HasFormContentType || !Request.ContentLength.HasValue || Request.ContentLength.Value > MandiGalleryStorage.MaxBatchBytes + 65536)
        { Response.StatusCode = 413; return; }
        var form = await Request.ReadFormAsync();
        var action = form["action"].ToString();
        var images = new List<byte[]>();
        if (action == "add")
        {
            if (form.Files.Count < 1 || form.Files.Count > MandiGalleryStorage.MaxBatch || form.Files.Any(f => f.Name != "photo" || f.Length <= 0 || f.Length > MandiGalleryStorage.MaxBytes) || form.Files.Sum(f => f.Length) > MandiGalleryStorage.MaxBatchBytes)
                throw new BadRequestException("اختر حتى أربع صور، كل صورة بحد أقصى 5 ميغابايت.");
            foreach (var file in form.Files) {
                using var stream = new MemoryStream();
                await file.CopyToAsync(stream);
                images.Add(stream.ToArray());
            }
        } else if (form.Files.Count != 0) throw new BadRequestException("عملية صور غير صحيحة.");
        ApplicationData.Businesses.ChangeMandiItemPhotos(Business, Item, action, Photo, images.ToArray(), GetUserName());
        Response.Redirect(new InventoryItemView { Business = Business, Key = Item, Referrer = new InventoryItems { Business = Business }.ToUrl() }.ToUrl());
    }
}
