using System;
using System.IO;
using System.Runtime.InteropServices;

namespace ManagerServer;

// Linux worker restrictions. Landlock applies to the decoding thread; seccomp TSYNC
// denies network sockets and process execution for every thread. No permissive Linux fallback.
internal static class MandiMediaSandbox
{
    const ulong Execute=1, ReadFile=4, ReadDir=8;
    const int OPath=0x200000, OCloseExec=0x80000;
    [StructLayout(LayoutKind.Sequential)] struct Ruleset { public ulong Access; }
    [StructLayout(LayoutKind.Sequential,Pack=1)] struct PathRule { public ulong Access; public int Parent; }
    [DllImport("libc",EntryPoint="syscall",SetLastError=true)] static extern long Version(long nr,IntPtr attr,nuint size,uint flags);
    [DllImport("libc",EntryPoint="syscall",SetLastError=true)] static extern long Create(long nr,ref Ruleset attr,nuint size,uint flags);
    [DllImport("libc",EntryPoint="syscall",SetLastError=true)] static extern long Add(long nr,int fd,int type,ref PathRule attr,uint flags);
    [DllImport("libc",EntryPoint="syscall",SetLastError=true)] static extern long Restrict(long nr,int fd,uint flags);
    [DllImport("libc",SetLastError=true)] static extern int open(string path,int flags);
    [DllImport("libc")] static extern int close(int fd);
    [DllImport("libc",SetLastError=true)] static extern int prctl(int option,nuint a,nuint b,nuint c,nuint d);
    [DllImport("libseccomp.so.2")] static extern IntPtr seccomp_init(uint action);
    [DllImport("libseccomp.so.2")] static extern int seccomp_attr_set(IntPtr ctx,uint attribute,uint value);
    [DllImport("libseccomp.so.2")] static extern int seccomp_syscall_resolve_name(string name);
    [DllImport("libseccomp.so.2")] static extern int seccomp_rule_add(IntPtr ctx,uint action,int syscall,uint count);
    [DllImport("libseccomp.so.2")] static extern int seccomp_load(IntPtr ctx);
    [DllImport("libseccomp.so.2")] static extern void seccomp_release(IntPtr ctx);

    internal static void Enter()
    {
        if(RuntimeInformation.ProcessArchitecture is not (Architecture.X64 or Architecture.Arm64)) throw new IOException("Unsupported Linux worker architecture");
        long abi=Version(444,IntPtr.Zero,0,1);
        if(abi<3) throw new IOException("Landlock ABI 3 required");
        var attr=new Ruleset{Access=(1UL<<15)-1};
        int fd=(int)Create(444,ref attr,(nuint)Marshal.SizeOf<Ruleset>(),0);
        if(fd<0) throw new IOException("Landlock ruleset unavailable");
        try
        {
            void Permit(string path)
            {
                if(!Directory.Exists(path)) return;
                int dir=open(path,OPath|OCloseExec);
                if(dir<0) throw new IOException("Worker library path unavailable");
                try {
                    var rule=new PathRule{Access=Execute|ReadFile|ReadDir,Parent=dir};
                    if(Add(445,fd,1,ref rule,0)!=0) throw new IOException("Landlock rule rejected");
                } finally {close(dir);}
            }
            Permit(AppContext.BaseDirectory);
            Permit(Path.GetDirectoryName(typeof(MandiMediaSandbox).Assembly.Location)!);
            Permit(RuntimeEnvironment.GetRuntimeDirectory());
            Permit("/usr/lib"); Permit("/usr/lib64"); Permit("/lib"); Permit("/lib64");
            if(prctl(38,1,0,0,0)!=0 || Restrict(446,fd,0)!=0) throw new IOException("Landlock enforcement failed");
        }
        finally {close(fd);}
        var ctx=seccomp_init(0x7fff0000);
        if(ctx==IntPtr.Zero) throw new IOException("seccomp unavailable");
        try
        {
            if(seccomp_attr_set(ctx,4,1)!=0) throw new IOException("seccomp TSYNC unavailable");
            foreach(var name in new[]{"socket","socketpair","connect","bind","listen","accept","accept4","execve","execveat","ptrace","process_vm_readv","process_vm_writev","pidfd_getfd","io_uring_setup"})
            {
                int nr=seccomp_syscall_resolve_name(name);
                if(nr<0 || seccomp_rule_add(ctx,0x00050001,nr,0)!=0) throw new IOException("Worker syscall restriction unavailable");
            }
            if(seccomp_load(ctx)!=0) throw new IOException("Worker syscall restriction failed");
        }
        finally {seccomp_release(ctx);}
    }
}
