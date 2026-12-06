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
    internal sealed class MediaBusyException : Exception { }
    internal static void CheckPreparationBudget(System.Diagnostics.Stopwatch timer)
    {
        if (timer.Elapsed >= TimeSpan.FromSeconds(15)) throw new MediaBusyException();
    }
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
            if (images.Length != 0) throw new BadRequestException(ManagerServer.Globalization.Strings.MandiInvalidImageRequest);
            return Array.Empty<PreparedPhoto>();
        }
        if (images.Length < 1 || images.Length > MaxBatch || images.Sum(x => (long)(x?.Length ?? 0)) > MaxBatchBytes)
            throw new BadRequestException(ManagerServer.Globalization.Strings.MandiFourImages);
        var timer = System.Diagnostics.Stopwatch.StartNew();
        return images.Select(bytes => {
            CheckPreparationBudget(timer);
            var prepared = MandiImageValidation.Prepare(bytes);
            CheckPreparationBudget(timer);
            if (prepared.Type == null) throw new BadRequestException(ManagerServer.Globalization.Strings.MandiInvalidImage);
            return new PreparedPhoto(bytes, prepared.Type, prepared.Preview);
        }).ToArray();
    }

    internal static bool ChangeBatch(SQLiteConnection db, Guid item, string action, Guid photo, byte[][] images, string user)
        {
        Promotion promotion = null;
        if (action == "primary" || action == "delete-primary")
        {
            var primary = db.Find<ApplicationData.Image>(item);
            var keys = action == "primary" ? new[]{photo} : List(db,item);
            foreach (var key in keys)
            {
                var row = Read(db,item,key);
                if (row == null) continue;
                var value = MandiImageValidation.Prepare(row.Content);
                if (value.Type == null) continue;
                promotion = new Promotion(key,row.Timestamp,new PreparedPhoto(row.Content,value.Type,value.Preview),primary?.Timestamp ?? 0, MandiImageValidation.Thumbnail(primary?.Content));
                break;
            }
        }
        return ChangePrepared(db,item,action,photo,PrepareBatch(action,images),user,promotion);
    }

    internal sealed record Promotion(Guid Key, long Timestamp, PreparedPhoto Image, long PrimaryTimestamp, byte[] PreviousPreview);
    internal static bool ChangePrepared(SQLiteConnection db, Guid item, string action, Guid photo, PreparedPhoto[] prepared, string user, Promotion promotion = null)
    {
        var images = prepared.Select(x=>x.Bytes).ToArray();
        var types = prepared.Select(x=>x.Type).ToArray();
        using var tx = db.BeginTransaction();
        var changed = false;
        var primary = db.Find<ApplicationData.Image>(item);
        void SavePrimary(PreparedPhoto value)
        {
            var timestamp = DateTime.UtcNow.Ticks;
            tx.InsertOrReplace(new ApplicationData.Image { Key=item, ContentType=value.Type, Content=value.Bytes, Timestamp=timestamp });
            if (value.Preview != null) tx.InsertOrReplace(new ApplicationData.MandiPrimaryPreview { Key=item, Timestamp=timestamp, Content=value.Preview });
            else tx.Delete<ApplicationData.MandiPrimaryPreview>(item);
        }
        void EnsureSnapshot(ApplicationData.MandiItemPhoto row)
        {
            if (promotion == null || row == null || row.Key != promotion.Key || row.Timestamp != promotion.Timestamp ||
                (primary?.Timestamp ?? 0) != promotion.PrimaryTimestamp ||
                !row.Content.SequenceEqual(promotion.Image.Bytes))
                throw new BadRequestException(ManagerServer.Globalization.Strings.MandiImageChanged);
        }
        void Audit(string operation, Guid key) => tx.Insert(new ApplicationData.MandiItemPhotoAudit { Key = Guid.CreateVersion7(), Item = item, Photo = key, Action = operation, User = user ?? string.Empty, Timestamp = DateTime.UtcNow.Ticks });
        if (action == "add") {
            if (List(db,item).Length + images.Length - (primary == null ? 1 : 0) > MaxSecondary)
                throw new BadRequestException(ManagerServer.Globalization.Strings.MandiGalleryLimit);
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
            if (row == null) throw new BadRequestException(ManagerServer.Globalization.Strings.MandiImageNotInItem);
            if (action == "primary") {
                EnsureSnapshot(row);
                tx.Delete<ApplicationData.MandiItemPhoto>(row.Key);
                SavePrimary(promotion.Image);
                if (primary != null) {
                    var previous=Guid.CreateVersion7();
                    tx.Insert(new ApplicationData.MandiItemPhoto { Key=previous, Item=item, ContentType=primary.ContentType, Content=primary.Content, Timestamp=primary.Timestamp, Thumbnail=promotion.PreviousPreview }); Audit("retain-previous-primary",previous);
                }
                Audit("promote-primary",row.Key); changed=true;
            } else { tx.Delete<ApplicationData.MandiItemPhoto>(row.Key); Audit("delete-secondary",row.Key); }
        } else if (action == "delete-primary") {
            if (photo != Guid.Empty || primary == null) throw new BadRequestException(ManagerServer.Globalization.Strings.MandiNoPrimaryImage);
            var next=promotion == null || promotion.Key == Guid.Empty ? null : Read(db,item,promotion.Key);
            if (next != null) {
                EnsureSnapshot(next);
                SavePrimary(promotion.Image);
                tx.Delete<ApplicationData.MandiItemPhoto>(next.Key); Audit("promote-after-delete",next.Key);
            } else {
                if (promotion != null && primary.Timestamp != promotion.PrimaryTimestamp) throw new BadRequestException(ManagerServer.Globalization.Strings.MandiImageChanged);
                if (List(db,item).Length>0) throw new BadRequestException(ManagerServer.Globalization.Strings.MandiInvalidSecondary);
                tx.Delete<ApplicationData.Image>(item);
                tx.Delete<ApplicationData.MandiPrimaryPreview>(item);
            }
            Audit("delete-primary",item); changed=true;
        } else throw new BadRequestException(ManagerServer.Globalization.Strings.MandiUnknownOperation);
        tx.Commit(); return changed;
    }
}
