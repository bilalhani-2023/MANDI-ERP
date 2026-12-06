using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace ManagerServer;

// Bounded binary IPC. No filenames, database handles, credentials or HTTP endpoints.
// A failed worker never returns image data to the storage transaction.
internal static class MandiMediaWorker
{
    private const int MaxPreview = 1024 * 1024;
    private const long MaxWorkingSet = 512L * 1024 * 1024;
    private static readonly SemaphoreSlim Slots = new(1,1);

    private static ProcessStartInfo StartInfo()
    {
        var server = typeof(MandiMediaWorker).Assembly;
        var entry = System.Reflection.Assembly.GetEntryAssembly();
        var executable = Environment.ProcessPath ?? throw new IOException("No process executable");
        var info = new ProcessStartInfo
        {
            UseShellExecute=false, RedirectStandardInput=true, RedirectStandardOutput=true,
            RedirectStandardError=true, CreateNoWindow=true, WorkingDirectory=Path.GetDirectoryName(server.Location)!
        };
        if (entry == server && !Path.GetFileNameWithoutExtension(executable).Equals("dotnet",StringComparison.OrdinalIgnoreCase))
            info.FileName=executable;
        else
        {
            var host=Path.GetFileNameWithoutExtension(executable).Equals("dotnet",StringComparison.OrdinalIgnoreCase)
                ? executable : Environment.GetEnvironmentVariable("DOTNET_HOST_PATH");
            if (string.IsNullOrWhiteSpace(host))
                host=Path.GetFullPath(Path.Combine(RuntimeEnvironment.GetRuntimeDirectory(),"..","..","..",OperatingSystem.IsWindows()?"dotnet.exe":"dotnet"));
            info.FileName=Path.GetFullPath(host);
            if (entry != server)
            {
                // ProjectReference test hosts use their own resolved dependency/runtime manifests.
                var entryStem=Path.Combine(Path.GetDirectoryName(entry.Location)!,Path.GetFileNameWithoutExtension(entry.Location));
                info.ArgumentList.Add("exec");
                info.ArgumentList.Add("--runtimeconfig"); info.ArgumentList.Add(entryStem+".runtimeconfig.json");
                info.ArgumentList.Add("--depsfile"); info.ArgumentList.Add(entryStem+".deps.json");
            }
            info.ArgumentList.Add(server.Location);
        }
        info.ArgumentList.Add("--mandi-media-worker");
        info.Environment.Clear();
        info.Environment["DOTNET_GCHeapHardLimit"]="0x18000000";
        info.Environment["DOTNET_EnableDiagnostics"]="0";
        info.Environment["DOTNET_SYSTEM_GLOBALIZATION_INVARIANT"]="1";
        if (OperatingSystem.IsWindows())
        {
            var windows=Environment.GetEnvironmentVariable("SystemRoot");
            if (!string.IsNullOrEmpty(windows)) info.Environment["SystemRoot"]=windows;
        }
        return info;
    }

    internal static (string Type, byte[] Preview) Run(byte[] bytes,bool prepare)
        => RunControlled(bytes,prepare,null);

    // The callback is used only by the regression assembly to suspend the actual worker.
    // No environment variable or request can select a test mode in the application.
    internal static (string Type, byte[] Preview) RunControlled(byte[] bytes,bool prepare,Action<int> started)
    {
        if (bytes==null || bytes.Length<24 || bytes.Length>MandiGalleryStorage.MaxBytes) return (null,null);
        // Short bounded admission absorbs an overlapping validated-image read, never queues an unbounded decode.
        if (!Slots.Wait(500)) throw new MandiGalleryStorage.MediaBusyException();
        Process child=null;
        var clock=Stopwatch.StartNew();
        using var deadline=new CancellationTokenSource(TimeSpan.FromSeconds(13));
        try
        {
            child=Process.Start(StartInfo()) ?? throw new IOException("Media worker did not start");
            started?.Invoke(child.Id);
            return Exchange(child,bytes,prepare,deadline.Token).GetAwaiter().GetResult();
        }
        catch(Exception e) when(e is IOException or OperationCanceledException or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            Console.Error.WriteLine("[MANDI-MEDIA] worker request failed type="+e.GetType().Name);
            throw new MandiGalleryStorage.MediaBusyException();
        }
        finally
        {
            bool terminated=false;
            try
            {
                if(child!=null && !child.HasExited)
                {
                    child.Kill(entireProcessTree:true);
                    if(!child.WaitForExit(1500)) throw new InvalidOperationException("Media worker termination not confirmed");
                    Console.Error.WriteLine($"[MANDI-MEDIA] worker-terminated elapsed_ms={clock.ElapsedMilliseconds}");
                }
                terminated=true;
            }
            finally { child?.Dispose(); if(terminated) Slots.Release(); }
        }
    }

    private static async Task<(string Type,byte[] Preview)> Exchange(Process child,byte[] bytes,bool prepare,CancellationToken token)
    {
        var stderr=child.StandardError.BaseStream.CopyToAsync(Stream.Null,token);
        var input=child.StandardInput.BaseStream;
        var output=child.StandardOutput.BaseStream;
        var header=new byte[5]; header[0]=prepare?(byte)1:(byte)0;
        System.Buffers.Binary.BinaryPrimitives.WriteInt32LittleEndian(header.AsSpan(1),bytes.Length);
        var transfer=Transfer();
        async Task<(string Type,byte[] Preview)> Transfer()
        {
            await input.WriteAsync(header,token);
            await input.WriteAsync(bytes,token);
            await input.FlushAsync(token);
            child.StandardInput.Close();
            var response=new byte[5];
            await output.ReadExactlyAsync(response,token);
            int length=System.Buffers.Binary.BinaryPrimitives.ReadInt32LittleEndian(response.AsSpan(1));
            if(response[0]>2 || length<0 || length>MaxPreview || (response[0]==0&&length!=0) || (!prepare&&length!=0))
                throw new IOException("Invalid worker response");
            byte[] preview=length==0?null:new byte[length];
            if(preview!=null) await output.ReadExactlyAsync(preview,token);
            if(await output.ReadAsync(new byte[1],token)!=0) throw new IOException("Unexpected worker output");
            await child.WaitForExitAsync(token);
            await stderr;
            if(child.ExitCode!=0) throw new IOException("Worker failure");
            return (response[0]==1?"image/png":response[0]==2?"image/jpeg":null,preview);
        }
        // Bound native as well as managed memory. A sampled RSS ceiling is not an OS quota.
        while(!transfer.IsCompleted)
        {
            await Task.WhenAny(transfer,Task.Delay(50,token));
            token.ThrowIfCancellationRequested();
            // Process exit may race the RSS sample; let IPC/exit-code validation decide success.
            try {
                child.Refresh();
                if(!child.HasExited && child.WorkingSet64>MaxWorkingSet) throw new IOException("Worker memory ceiling");
            }
            catch(InvalidOperationException) when(child.HasExited) {}
            catch(System.ComponentModel.Win32Exception) when(child.HasExited) {}
        }
        return await transfer;
    }

    internal static int Child()
    {
        try
        {
            // Initialize streams before entering the Linux restriction boundary.
            using var input=Console.OpenStandardInput();
            using var output=Console.OpenStandardOutput();
            if(OperatingSystem.IsLinux()) MandiMediaSandbox.Enter();
            MandiMediaResourceLimits.Apply();
            var header=new byte[5]; input.ReadExactly(header);
            int length=System.Buffers.Binary.BinaryPrimitives.ReadInt32LittleEndian(header.AsSpan(1));
            if(header[0]>1 || length<24 || length>MandiGalleryStorage.MaxBytes) return 2;
            var bytes=new byte[length]; input.ReadExactly(bytes);
            if(input.ReadByte()!=-1) return 2;
            var result=header[0]==1?MandiImageValidation.PrepareCore(bytes):(MandiImageValidation.Validate(bytes),(byte[])null);
            byte code=result.Item1=="image/png"?(byte)1:result.Item1=="image/jpeg"?(byte)2:(byte)0;
            var preview=result.Item2;
            if((preview?.Length??0)>MaxPreview) return 2;
            header[0]=code;
            System.Buffers.Binary.BinaryPrimitives.WriteInt32LittleEndian(header.AsSpan(1),preview?.Length??0);
            output.Write(header);
            if(preview!=null) output.Write(preview);
            output.Flush();
            return 0;
        }
        catch(Exception) { return 2; }
    }
}
