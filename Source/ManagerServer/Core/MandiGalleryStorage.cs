using System;
using System.Linq;
using ManagerServer.Orm;
using ManagerServer.Endpoints;

namespace ManagerServer;

// All changes use a single SQLite transaction under the existing business lock.
// No financial objects, quantity movements, or posting methods are modified.
internal static class MandiGalleryStorage
{
    internal const int MaxBytes = 5 * 1024 * 1024;
    internal const int MaxSecondary = 12;

    internal const int MaxBatch = 4;
    internal const int MaxBatchBytes = 20 * 1024 * 1024;
    internal static string ImageType(byte[] b) => MandiImageValidation.Validate(b);

    internal static Guid[] List(SQLiteConnection db, Guid item) => db.Query<ApplicationData.MandiItemPhoto>(
        "SELECT Key, Item, Timestamp FROM MandiItemPhotos WHERE Item = ? ORDER BY Timestamp, Key LIMIT 12", item).Select(x => x.Key).ToArray();

    internal static ApplicationData.MandiItemPhoto Read(SQLiteConnection db, Guid item, Guid photo)
    {
        var row = db.Find<ApplicationData.MandiItemPhoto>(photo);
        return row?.Item == item ? row : null;
    }

    internal static ApplicationData.MandiItemPhoto ReadPreview(SQLiteConnection db, Guid item, Guid photo)
    {
        var preview = db.Query<ApplicationData.MandiItemPhoto>("SELECT Key, Item, Timestamp, 'image/png' AS ContentType, Thumbnail AS Content FROM MandiItemPhotos WHERE Key = ? AND Item = ? AND length(Thumbnail) > 0", photo, item).FirstOrDefault();
        return preview ?? Read(db, item, photo);
    }

    internal static ApplicationData.MandiItemPhotoAudit[] AuditHistory(SQLiteConnection db, Guid item) => db.Query<ApplicationData.MandiItemPhotoAudit>(
        "SELECT Key, Item, Photo, Action, User, Timestamp FROM MandiItemPhotoAudit WHERE Item = ? ORDER BY Timestamp DESC, Key DESC LIMIT 30", item).ToArray();

    // Compatibility wrapper for the previous regression runner.
    internal static bool Change(SQLiteConnection db, Guid item, string action, Guid photo, byte[] bytes)
        => ChangeBatch(db, item, action, photo, bytes == null ? Array.Empty<byte[]>() : new[] { bytes }, "regression");

    internal sealed record PreparedPhoto(byte[] Bytes, string Type, byte[] Preview);
    internal static PreparedPhoto[] PrepareBatch(string action, byte[][] images)
    {
        images ??= Array.Empty<byte[]>();
        if (action != "add") {
            if (images.Length != 0) throw new BadRequestException("طلب صور غير صحيح.");
            return Array.Empty<PreparedPhoto>();
        }
        if (images.Length < 1 || images.Length > MaxBatch || images.Sum(x => (long)(x?.Length ?? 0)) > MaxBatchBytes)
            throw new BadRequestException("اختر حتى أربع صور في المرة الواحدة.");
        return images.Select(bytes => {
            var prepared = MandiImageValidation.Prepare(bytes);
            if (prepared.Type == null) throw new BadRequestException("إحدى الصور غير صالحة أو تتجاوز الحجم أو الأبعاد المسموحة. لم تحفظ أي صورة.");
            return new PreparedPhoto(bytes, prepared.Type, prepared.Preview);
        }).ToArray();
    }

    internal static bool ChangeBatch(SQLiteConnection db, Guid item, string action, Guid photo, byte[][] images, string user)
        => ChangePrepared(db,item,action,photo,PrepareBatch(action,images),user);

    internal static bool ChangePrepared(SQLiteConnection db, Guid item, string action, Guid photo, PreparedPhoto[] prepared, string user)
    {
        var images = prepared.Select(x=>x.Bytes).ToArray();
        var types = prepared.Select(x=>x.Type).ToArray();
        using var tx = db.BeginTransaction();
        var changed = false;
        var primary = db.Find<ApplicationData.Image>(item);
        void Audit(string operation, Guid key) => tx.Insert(new ApplicationData.MandiItemPhotoAudit { Key = Guid.CreateVersion7(), Item = item, Photo = key, Action = operation, User = user ?? string.Empty, Timestamp = DateTime.UtcNow.Ticks });
        if (action == "add") {
            if (List(db,item).Length + images.Length - (primary == null ? 1 : 0) > MaxSecondary)
                throw new BadRequestException("بلغت الحد الأقصى للصور الإضافية (12). لم تحفظ أي صورة.");
            for (int i=0;i<images.Length;i++) {
                var time=DateTime.UtcNow.Ticks;
                if (primary == null) {
                    primary = new ApplicationData.Image { Key=item, ContentType=types[i], Content=images[i], Timestamp=time };
                    tx.InsertOrReplace(primary);
                    if (prepared[i].Preview != null) tx.InsertOrReplace(new ApplicationData.MandiPrimaryPreview { Key=item, Timestamp=time, Content=prepared[i].Preview });
                    else tx.Delete<ApplicationData.MandiPrimaryPreview>(item);
                    Audit("add-primary",item); changed=true;
                } else {
                    var key=Guid.CreateVersion7();
                    tx.Insert(new ApplicationData.MandiItemPhoto { Key=key, Item=item, ContentType=types[i], Content=images[i], Timestamp=time, Thumbnail=prepared[i].Preview }); Audit("add-secondary",key);
                }
            }
        } else if (action == "primary" || action == "delete") {
            var row=Read(db,item,photo);
            if (row == null) throw new BadRequestException("الصورة غير موجودة ضمن هذا الصنف.");
            if (action == "primary") {
                var type=ImageType(row.Content);
                if (type == null) throw new BadRequestException("هذه الصورة غير مدعومة أو تالفة.");
                tx.Delete<ApplicationData.MandiItemPhoto>(row.Key);
                tx.InsertOrReplace(new ApplicationData.Image { Key=item, ContentType=type, Content=row.Content, Timestamp=DateTime.UtcNow.Ticks });
                if (primary != null) {
                    var previous=Guid.CreateVersion7();
                    tx.Insert(new ApplicationData.MandiItemPhoto { Key=previous, Item=item, ContentType=primary.ContentType, Content=primary.Content, Timestamp=primary.Timestamp, Thumbnail=MandiImageValidation.Thumbnail(primary.Content) }); Audit("retain-previous-primary",previous);
                }
                Audit("promote-primary",row.Key); changed=true;
            } else { tx.Delete<ApplicationData.MandiItemPhoto>(row.Key); Audit("delete-secondary",row.Key); }
        } else if (action == "delete-primary") {
            if (photo != Guid.Empty || primary == null) throw new BadRequestException("لا توجد صورة رئيسية.");
            var next=List(db,item).Select(key=>Read(db,item,key)).FirstOrDefault(x=>x!=null && ImageType(x.Content)!=null);
            if (next != null) {
                tx.InsertOrReplace(new ApplicationData.Image { Key=item, ContentType=ImageType(next.Content), Content=next.Content, Timestamp=DateTime.UtcNow.Ticks });
                tx.Delete<ApplicationData.MandiItemPhoto>(next.Key); Audit("promote-after-delete",next.Key);
            } else {
                if (List(db,item).Length>0) throw new BadRequestException("احذف الصور الإضافية التالفة أو عيّن صورة سليمة أولاً.");
                tx.Delete<ApplicationData.Image>(item);
            }
            Audit("delete-primary",item); changed=true;
        } else throw new BadRequestException("عملية غير معروفة.");
        if (changed && action != "add") tx.Delete<ApplicationData.MandiPrimaryPreview>(item);
        tx.Commit(); return changed;
    }
}
