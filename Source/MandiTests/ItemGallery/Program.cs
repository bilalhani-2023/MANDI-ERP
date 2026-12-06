using System.Reflection;
using ManagerServer;
using ManagerServer.Orm;
if(args.Length>0 && args[0]=="--arch002-sandbox-probe"){
    if(args.Length!=2 || !OperatingSystem.IsLinux())throw new ArgumentException("Linux synthetic sandbox probe");
    var sentinel=Path.GetFullPath(args[1]);
    if(!Path.GetFileName(sentinel).StartsWith("mandi-sandbox-",StringComparison.Ordinal)||!File.Exists(sentinel))throw new Exception("synthetic sentinel required");
    typeof(Database).Assembly.GetType("ManagerServer.MandiMediaSandbox",true)!.GetMethod("Enter",BindingFlags.Static|BindingFlags.NonPublic)!.Invoke(null,null);
    bool readDenied=false,writeDenied=false,socketDenied=false;
    try{File.ReadAllText(sentinel);}catch(UnauthorizedAccessException){readDenied=true;}catch(IOException){readDenied=true;}
    try{File.WriteAllText(sentinel,"must not write");}catch(UnauthorizedAccessException){writeDenied=true;}catch(IOException){writeDenied=true;}
    try{using var socket=new System.Net.Sockets.Socket(System.Net.Sockets.AddressFamily.InterNetwork,System.Net.Sockets.SocketType.Stream,System.Net.Sockets.ProtocolType.Tcp);}
    catch(System.Net.Sockets.SocketException){socketDenied=true;}catch(TypeInitializationException){socketDenied=true;}
    if(!readDenied||!writeDenied||!socketDenied)throw new Exception("sandbox negative probe failed");
    Console.WriteLine("PASS ARCH-002 Linux worker denied synthetic external file read/write and socket creation");
    return;
}
var t = typeof(Database).Assembly.GetType("ManagerServer.MandiGalleryStorage", true)!;
object Call(string name, params object[] args) {
    try { return t.GetMethod(name, BindingFlags.Static | BindingFlags.NonPublic)!.Invoke(null,args)!; }
    catch(TargetInvocationException e) when(e.InnerException != null) { throw e.InnerException; }
}
void Require(bool v,string label) { if(!v) throw new Exception(label); Console.WriteLine("PASS " + label); }
void Reject(System.Action act,string label) { try { act(); } catch(Exception e) when(e.GetType().Name == "BadRequestException") { Console.WriteLine("PASS " + label); return; } throw new Exception(label); }
var path = Path.Combine(Path.GetTempPath(), "mandi-gallery-"+Guid.NewGuid()+".sqlite");
var a=Guid.NewGuid(); var b=Guid.NewGuid(); var c=Guid.NewGuid();
var png=Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC");
var png2=Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC");
var bigPng=Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAlgAAAEsCAIAAACQX1rBAAAEhElEQVR4nO3VQQEAEADAQESQTxPlxfDYXYL9Nve5AwCq1u8AAPjJCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0owQgDQjBCDNCAFIM0IA0h53ygNB2mTmrwAAAABJRU5ErkJggg==");
var jpeg=Convert.FromBase64String("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDiKKKK9k+bP//Z");
var damaged=(byte[])png.Clone(); damaged[45]^=1;
var backup=path+".backup";
var cache=typeof(Database).Assembly.GetType("ManagerServer.MandiMediaReadValidation",true)!;
var slots=(SemaphoreSlim)cache.GetField("Slots",BindingFlags.Static|BindingFlags.NonPublic)!.GetValue(null)!;
var getType=cache.GetMethod("GetType",BindingFlags.Static|BindingFlags.NonPublic)!;
slots.Wait(); slots.Wait();
try {
    try { getType.Invoke(null,new object[]{jpeg}); throw new Exception("Expected busy"); }
    catch(TargetInvocationException ex) when(ex.InnerException?.GetType().Name=="BusyException") { Console.WriteLine("PASS busy is distinct from invalid image"); }
} finally { slots.Release(2); }
Require((string)getType.Invoke(null,new object[]{jpeg})! =="image/jpeg","valid JPEG accepted after congestion");
Require((string)getType.Invoke(null,new object[]{png})! =="image/png","valid PNG accepted");
Require(getType.Invoke(null,new object[]{damaged})==null,"damaged PNG rejected");

try {
    using(var db=new SQLiteConnection(path)) {
        using(var tx=db.BeginTransaction()) { tx.CreateTable<ApplicationData.Image>(); tx.CreateTable<ApplicationData.MandiItemPhoto>(); tx.CreateTable<ApplicationData.MandiPrimaryPreview>(); tx.CreateTable<ApplicationData.MandiItemPhotoAudit>(); tx.Commit(); }
        bool Change(Guid item,string action,Guid photo,byte[] bytes) => (bool)Call("Change",db,item,action,photo,bytes);
        Guid[] List(Guid item) => (Guid[])Call("List",db,item);
        Require(Change(a,"add",Guid.Empty,png),"first image becomes native primary");
        Require(!Change(a,"add",Guid.Empty,png2),"second image becomes secondary");
        var id=List(a).Single();
        Require(Call("Read",db,b,id)==null,"cross-item read rejected");
        Reject(()=>Change(b,"primary",id,null),"cross-item promotion rejected");
        Require(Change(a,"primary",id,null),"promotion changes native primary");
        Require(db.Find<ApplicationData.Image>(a).Content.SequenceEqual(png2),"native primary bytes updated");
        var old=List(a).Single(); Require(old!=id,"stale photo key retired");
        Require(((ApplicationData.MandiItemPhoto)Call("Read",db,a,old)).Content.SequenceEqual(png),"previous primary retained");
        Reject(()=>Change(a,"add",Guid.Empty,new byte[24]),"invalid image rejected");
        Require(!Change(a,"delete",old,null) && List(a).Length==0,"secondary deletion retains primary");
        for(int i=0;i<12;i++) Change(a,"add",Guid.Empty,png);
        Reject(()=>Change(a,"add",Guid.Empty,png),"gallery size limit");
        Require(List(a).Length==12,"rejected upload leaves gallery unchanged");
        bool Batch(Guid item, string action, Guid photo, byte[][] images) => (bool)Call("ChangeBatch",db,item,action,photo,images,"test-user");
        Reject(()=>Batch(c,"add",Guid.Empty,new[]{png,damaged}),"batch rejects bad CRC and writes nothing");
        Require(db.Find<ApplicationData.Image>(c)==null && List(c).Length==0,"invalid batch atomic rollback");
        Require(Batch(c,"add",Guid.Empty,new[]{png,bigPng,jpeg}),"three-image batch commits");
        Require(List(c).Length==2,"batch assigns primary and two secondaries");
        var preview=List(c).Select(id=>(ApplicationData.MandiItemPhoto)Call("Read",db,c,id)).First(x=>x.Thumbnail!=null && x.Thumbnail.Length>0);
        Console.WriteLine($"Thumbnail bytes: {preview.Thumbnail.Length}; source bytes: {preview.Content.Length}");
        Require((string)Call("ImageType",preview.Thumbnail)=="image/png","stored thumbnail is valid PNG");
        Require(preview.Thumbnail.Length<preview.Content.Length,"stored thumbnail is smaller than source");
        Require(((ApplicationData.MandiItemPhoto)Call("ReadPreview",db,c,preview.Key)).Content.SequenceEqual(preview.Thumbnail),"thumbnail endpoint query selects preview");
        Require(Call("ReadPreview",db,b,preview.Key)==null,"cross-item preview denied");
        Require(Batch(c,"delete-primary",Guid.Empty,Array.Empty<byte[]>()),"primary removal promotes secondary");
        Require(db.Find<ApplicationData.Image>(c)!=null && List(c).Length==1,"primary replacement retains remaining gallery");
        var audit=(ApplicationData.MandiItemPhotoAudit[])Call("AuditHistory",db,c);
        Require(audit.Length==5 && audit.All(x=>x.User=="test-user"),"atomic audit log includes authenticated actor");
        Reject(()=>Batch(c,"add",Guid.Empty,new[]{jpeg[..^5]}),"truncated JPEG rejected");

    }
    File.Copy(path,backup);
    using(var db=new SQLiteConnection(backup)) {
        Require(db.Find<ApplicationData.Image>(a).Content.SequenceEqual(png2),"primary persists after reopen");
        Require(((Guid[])Call("List",db,a)).Length==12,"gallery persists after reopen");
        Require(((ApplicationData.MandiItemPhotoAudit[])Call("AuditHistory",db,c)).Length==5,"audit persists in copied database");
        Require(db.Find<ApplicationData.Image>(c)!=null,"promoted primary persists in copied database");
    }
} finally { File.Delete(path); File.Delete(backup); }

var legacyPath=Path.Combine(Path.GetTempPath(),"mandi-legacy-"+Guid.NewGuid()+".sqlite");
try {
    using(var db=new SQLiteConnection(legacyPath)) {
        using(var tx=db.BeginTransaction()) {
            tx.CreateTable<ApplicationData.Image>();
            tx.CreateTable<ApplicationData.MandiItemPhoto>();
            tx.CreateTable<ApplicationData.MandiItemPhotoAudit>();
            tx.Insert(new ApplicationData.Image { Key=a, Content=png, ContentType="image/png",Timestamp=1 });
            tx.Commit();
        }
    }
    using(var db=new SQLiteConnection(legacyPath)) {
        using(var tx=db.BeginTransaction()) { tx.CreateTable<ApplicationData.MandiPrimaryPreview>();tx.Commit(); }
        Require(db.Find<ApplicationData.Image>(a).Content.SequenceEqual(png),"additive preview schema preserves legacy image");
    }
} finally { File.Delete(legacyPath); }

 // In-process comparison of the old per-read validation path and cached read path.
 // Not a whole-system baseline: same fixture, same process, same invocation count.
var validator=typeof(Database).Assembly.GetType("ManagerServer.MandiImageValidation",true)!;
var direct=validator.GetMethod("Validate",BindingFlags.Static|BindingFlags.NonPublic)!;
const int iterations=200;
object[] benchmarkArgs={bigPng};
void Measure(string name, MethodInfo method) {
    using var proc=System.Diagnostics.Process.GetCurrentProcess();
    for(int i=0;i<4;i++) RequireType(method.Invoke(null,benchmarkArgs));
    var cpu=proc.TotalProcessorTime; var alloc=GC.GetAllocatedBytesForCurrentThread();
    var watch=System.Diagnostics.Stopwatch.StartNew();
    for(int i=0;i<iterations;i++) RequireType(method.Invoke(null,benchmarkArgs));
    watch.Stop();proc.Refresh();
    Console.WriteLine($"BENCH {name} n={iterations} wall_ms={watch.Elapsed.TotalMilliseconds:F2} cpu_ms={(proc.TotalProcessorTime-cpu).TotalMilliseconds:F2} allocated_bytes={GC.GetAllocatedBytesForCurrentThread()-alloc} process_peak_rss_bytes={proc.PeakWorkingSet64}");
}
void RequireType(object result) { if(!Equals(result,"image/png")) throw new Exception("benchmark PNG validation failed"); }
Measure("direct_validation",direct);
Measure("warm_cache",getType);

 // Targeted candidate tests: genuine JPEG decoding, bounded PNG preview, busy semantics and pressure.
var prepare=validator.GetMethod("Prepare",BindingFlags.Static|BindingFlags.NonPublic)!;
var jpegSlots=(SemaphoreSlim)validator.GetField("JpegSlots",BindingFlags.Static|BindingFlags.NonPublic)!.GetValue(null)!;
var jpegPreview=((string Type,byte[] Preview))prepare.Invoke(null,new object[]{jpeg})!;
Require(jpegPreview.Type=="image/jpeg" && jpegPreview.Preview!=null,"JPEG creates a persisted PNG preview candidate");
Require((string)direct.Invoke(null,new object[]{jpegPreview.Preview})! == "image/png","JPEG preview is valid PNG");
// A successfully decoded image and its preview must be readable even while the worker is busy.
slots.Wait(); slots.Wait();
try {
    Require((string)getType.Invoke(null,new object[]{jpegPreview.Preview})! =="image/png","prepared thumbnail cache works under read-slot congestion");
} finally { slots.Release(2); }
Require(System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(jpegPreview.Preview.AsSpan(16,4))<=256 && System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(jpegPreview.Preview.AsSpan(20,4))<=256,"JPEG preview dimensions bounded");
jpegSlots.Wait();
try {
    try { prepare.Invoke(null,new object[]{jpeg}); throw new Exception("Expected JPEG busy"); }
    catch(TargetInvocationException e) when(e.InnerException?.GetType().Name=="JpegBusyException") { Console.WriteLine("PASS JPEG decoder busy distinct from corrupt image"); }
} finally { jpegSlots.Release(); }
// Suspend the actual worker process, not a mocked decoder or a cancellable Task.
if(OperatingSystem.IsLinux()) {
    var workerType=typeof(Database).Assembly.GetType("ManagerServer.MandiMediaWorker",true)!;
    var run=workerType.GetMethod("RunControlled",BindingFlags.Static|BindingFlags.NonPublic)!;
    int pid=0;
    var timeout=System.Diagnostics.Stopwatch.StartNew();
    bool timedOut=false;
    try {
        run.Invoke(null,new object[]{jpeg,true,(Action<int>)(id=>{
            pid=id;
            using var signal=System.Diagnostics.Process.Start("/bin/kill",$"-STOP {id}")!;
            signal.WaitForExit();
            Require(signal.ExitCode==0,"actual media child suspended");
        })});
    } catch(TargetInvocationException ex) when(ex.InnerException?.GetType().Name=="MediaBusyException") {timedOut=true;}
    Require(timedOut&&pid>0&&timeout.Elapsed<TimeSpan.FromSeconds(15),"hung media process terminated within 15 seconds");
    bool gone=false;
    try { using var process=System.Diagnostics.Process.GetProcessById(pid); gone=process.HasExited; }
    catch(ArgumentException){gone=true;}
    Require(gone,"timed-out worker PID no longer exists");
    var sentinel=Path.Combine(Path.GetTempPath(),"mandi-sandbox-"+Guid.NewGuid().ToString("N"));
    File.WriteAllText(sentinel,"synthetic secret");
    try{
        var exe=Environment.ProcessPath!;
        var info=new System.Diagnostics.ProcessStartInfo(exe){UseShellExecute=false,RedirectStandardOutput=true,RedirectStandardError=true};
        if(Path.GetFileNameWithoutExtension(exe).Equals("dotnet",StringComparison.OrdinalIgnoreCase))
            info.ArgumentList.Add(System.Reflection.Assembly.GetEntryAssembly()!.Location);
        info.ArgumentList.Add("--arch002-sandbox-probe");info.ArgumentList.Add(sentinel);
        using var probe=System.Diagnostics.Process.Start(info)!;
        var output=probe.StandardOutput.ReadToEndAsync();
        try{await probe.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(10));}
        finally{if(!probe.HasExited){probe.Kill(true);await probe.WaitForExitAsync();}}
        Require(probe.ExitCode==0&&(await output).Contains("PASS ARCH-002"),"actual Linux restriction denies file and socket operations");
        Require(File.ReadAllText(sentinel)=="synthetic secret","sandbox sentinel unchanged");
    }finally{File.Delete(sentinel);}
    Require(((string Type,byte[] Preview))prepare.Invoke(null,new object[]{jpeg})! is var recovered && recovered.Type=="image/jpeg","next image succeeds after worker termination");
}
var pressureWatch=System.Diagnostics.Stopwatch.StartNew();
int completed=0,busy=0;
await Task.WhenAll(Enumerable.Range(0,8).Select(worker=>Task.Run(()=>{
    for(int k=0;k<32;k++) {
        try {
            var result=((string Type,byte[] Preview))prepare.Invoke(null,new object[]{jpeg})!;
            if(result.Type!="image/jpeg" || result.Preview==null) throw new Exception("valid JPEG falsely rejected under pressure");
            Interlocked.Increment(ref completed);
        } catch(TargetInvocationException e) when(e.InnerException?.GetType().Name=="JpegBusyException") { Interlocked.Increment(ref busy); }
    }
})));
Require(completed>0 && completed+busy==256,"bounded JPEG pressure accounts for every valid request");
using(var proc=System.Diagnostics.Process.GetCurrentProcess()) Console.WriteLine($"PRESSURE requests=256 completed={completed} busy={busy} wall_ms={pressureWatch.Elapsed.TotalMilliseconds:F2} peak_rss_bytes={proc.PeakWorkingSet64}");

// Synthetic baseline grayscale JPEG: one DC-zero and one EOB bit per 8x8 block.
// No downloaded images, extra encoder dependency or real inventory data.
byte[] SyntheticJpeg(int width,int height) {
    var bytes=new List<byte>{0xff,0xd8};
    void Segment(byte marker,byte[] payload) {
        int length=payload.Length+2;
        bytes.AddRange(new byte[]{0xff,marker,(byte)(length>>8),(byte)length});
        bytes.AddRange(payload);
    }
    Segment(0xdb,new byte[]{0}.Concat(Enumerable.Repeat((byte)1,64)).ToArray());
    Segment(0xc0,new byte[]{8,(byte)(height>>8),(byte)height,(byte)(width>>8),(byte)width,1,1,0x11,0});
    // A single one-bit code (0) in each Huffman table.
    byte[] Huffman(byte id) => new byte[]{id,1}.Concat(new byte[15]).Concat(new byte[]{0}).ToArray();
    Segment(0xc4,Huffman(0).Concat(Huffman(0x10)).ToArray());
    Segment(0xda,new byte[]{1,1,0,0,63,0});
    int bits=checked(((width+7)/8)*((height+7)/8)*2);
    bytes.AddRange(new byte[bits/8]);
    if(bits%8!=0) bytes.Add((byte)((1<<(8-bits%8))-1));
    bytes.AddRange(new byte[]{0xff,0xd9});
    return bytes.ToArray();
}
(string Type,byte[] Preview) PrepareImage(byte[] bytes)=>
    ((string Type,byte[] Preview))prepare.Invoke(null,new object[]{bytes})!;
void CheckPreview(byte[] bytes,int expectedW,int expectedH) {
    var result=PrepareImage(bytes);
    Require(result.Type=="image/jpeg" && result.Preview!=null,"valid synthetic JPEG decoded");
    Require((string)direct.Invoke(null,new object[]{result.Preview})! == "image/png","generated preview PNG validates");
    Require(System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(result.Preview.AsSpan(16,4))==expectedW &&
        System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(result.Preview.AsSpan(20,4))==expectedH,"thumbnail aspect ratio and dimensions");
}
var largeJpeg=SyntheticJpeg(4000,4000);
using(var proc=System.Diagnostics.Process.GetCurrentProcess()) {
    var cpu=proc.TotalProcessorTime;
    var sw=System.Diagnostics.Stopwatch.StartNew();
    CheckPreview(largeJpeg,256,256);
    sw.Stop();proc.Refresh();
    Console.WriteLine($"LARGE_JPEG pixels=16000000 input_bytes={largeJpeg.Length} wall_ms={sw.Elapsed.TotalMilliseconds:F2} cpu_ms={(proc.TotalProcessorTime-cpu).TotalMilliseconds:F2} peak_rss_bytes={proc.PeakWorkingSet64}");
}
Require(PrepareImage(SyntheticJpeg(4096,4096)).Type==null,"reject JPEG above pixel budget before decode");
Require(PrepareImage(SyntheticJpeg(8193,8)).Type==null,"reject JPEG above dimension budget before decode");
Require(PrepareImage(largeJpeg[..^2]).Type==null,"reject large JPEG missing end marker");
// Malformed table/frame/scan inputs are rejected before invoking the managed JPEG decoder.
int MarkerOffset(byte[] data,byte marker) {
    for(int i=2;i<data.Length-1;i++) if(data[i]==255 && data[i+1]==marker) return i;
    throw new Exception("Synthetic JPEG marker not found");
}
void RejectMutation(byte marker,int offset,byte value,string label) {
    var input=SyntheticJpeg(16,16);
    input[MarkerOffset(input,marker)+offset]=value;
    Require(PrepareImage(input).Type==null,label);
}
RejectMutation(0xc0,11,0,"reject zero sampling factor");
RejectMutation(0xc0,11,0x55,"reject out-of-range sampling factor");
RejectMutation(0xc0,12,4,"reject invalid quantization selector");
RejectMutation(0xda,5,9,"reject unknown scan component");
RejectMutation(0xda,6,0x44,"reject invalid Huffman selectors");
RejectMutation(0xda,8,64,"reject invalid sequential spectral end");
RejectMutation(0xc4,5,3,"reject oversubscribed Huffman table");
// Keep the original invalid fixture as a permanent rejection regression.
var brokenProgressiveJpeg=Convert.FromBase64String("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wgARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAVAQEBAAAAAAAAAAAAAAAAAAADBf/aAAwDAQACEAMQAAABiik//8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQABBQIf/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQAGPwIf/8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQABPyEf/9oADAMBAAIAAwAAABAP/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxB//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxB//8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQABPxAf/9k=");
Require(direct.Invoke(null,new object[]{brokenProgressiveJpeg})==null,"reject malformed original progressive fixture at admission");
Require(PrepareImage(brokenProgressiveJpeg).Type==null,"reject malformed original progressive fixture without decoder");
// Synthetic 16x16 RGB gradient, encoded independently with Pillow 12.3.0/libjpeg, progressive=true, quality=85.
// SHA256: 60eb1d76042bf9ace1691c9208cfbd8446656ff2022c9b70fe38984daed56795
var progressiveJpeg=Convert.FromBase64String("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wgARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAABgX/xAAVAQEBAAAAAAAAAAAAAAAAAAAAAv/aAAwDAQACEAMQAAABEJr6eH//xAAVEAEBAAAAAAAAAAAAAAAAAAAEAP/aAAgBAQABBQIw4w4w4w7/xAAXEQEAAwAAAAAAAAAAAAAAAAAFACEx/9oACAEDAQE/AQ3Muf/EABURAQEAAAAAAAAAAAAAAAAAAAMA/9oACAECAQE/ATa//8QAFRABAQAAAAAAAAAAAAAAAAAAADH/2gAIAQEABj8CiIj/xAAVEAEBAAAAAAAAAAAAAAAAAAAAMf/aAAgBAQABPyGBAgQP/9oADAMBAAIAAwAAABBn/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxBn/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxAf/8QAFRABAQAAAAAAAAAAAAAAAAAAAPH/2gAIAQEAAT8QioqKiv/Z");
Require(Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(progressiveJpeg)).Equals("60EB1D76042BF9ACE1691C9208CFBD8446656FF2022C9B70FE38984DAED56795",StringComparison.Ordinal),"progressive fixture integrity");
Require((string)direct.Invoke(null,new object[]{progressiveJpeg})! == "image/jpeg","valid progressive admission independent of decoder");
CheckPreview(progressiveJpeg,16,16);
var invalidProgressive=(byte[])progressiveJpeg.Clone();
int progressiveScan=MarkerOffset(invalidProgressive,0xda);
int scanLength=(invalidProgressive[progressiveScan+2]<<8)|invalidProgressive[progressiveScan+3];
invalidProgressive[progressiveScan+2+scanLength-2]=64;
Require(PrepareImage(invalidProgressive).Type==null,"reject malformed progressive spectral selection");
Require(PrepareImage(SyntheticJpeg(16,16)).Type=="image/jpeg","decoder remains available after malformed input");
var landscapeJpeg=SyntheticJpeg(1200,900);
CheckPreview(landscapeJpeg,256,192);
// Retry only an explicitly busy decoder; never convert congestion into invalid image.
var retryWatch=System.Diagnostics.Stopwatch.StartNew();
int retrySuccess=0,retries=0;
await Task.WhenAll(Enumerable.Range(0,4).Select(worker=>Task.Run(async ()=>{
    for(int n=0;n<4;n++) {
        bool done=false;
        for(int attempt=0;attempt<60;attempt++) {
            try {
                var image=PrepareImage(landscapeJpeg);
                if(image.Type!="image/jpeg"||image.Preview==null) throw new Exception("valid image rejected during retry workload");
                Interlocked.Increment(ref retrySuccess);done=true;break;
            } catch(TargetInvocationException ex) when(ex.InnerException?.GetType().Name=="JpegBusyException") {
                Interlocked.Increment(ref retries);
                await Task.Delay(25+worker*11);
            }
        }
        if(!done)throw new Exception("bounded retry workload did not finish");
    }
})));
Require(retrySuccess==16,"all 16 valid 1.08 MP JPEG requests complete under bounded test retries");
using(var proc=System.Diagnostics.Process.GetCurrentProcess()) Console.WriteLine($"RETRY_PRESSURE completed={retrySuccess} busy_retries={retries} wall_ms={retryWatch.Elapsed.TotalMilliseconds:F2} peak_rss_bytes={proc.PeakWorkingSet64}");
