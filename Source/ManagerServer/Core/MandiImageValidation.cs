using System;
using System.Buffers.Binary;
using System.IO;
using System.IO.Compression;
using System.Threading;
using StbImageNext;

namespace ManagerServer;

// PNG scanlines are bounded and checked. JPEG Validate checks framing; Prepare additionally
// decodes with the pinned managed codec after dimension checks. Legacy read validation is not full JPEG decode.
internal static class MandiImageValidation
{
    const int MaxDimension = 8192;
    const long MaxPixels = 16000000;
    // Decode one JPEG at a time, outside the native business lock.
    private static readonly SemaphoreSlim JpegSlots = new(1,1);
    private static readonly SemaphoreSlim PngPrepareSlots = new(1,1);
    internal sealed class JpegBusyException : Exception { }
    static uint U32(ReadOnlySpan<byte> s) => BinaryPrimitives.ReadUInt32BigEndian(s);
    static int U16(ReadOnlySpan<byte> s) => BinaryPrimitives.ReadUInt16BigEndian(s);
    static bool Size(int w, int h) => w > 0 && h > 0 && w <= MaxDimension && h <= MaxDimension && (long)w * h <= MaxPixels;
    static uint Crc(ReadOnlySpan<byte> s)
    {
        uint crc = 0xffffffff;
        foreach (byte b in s) { crc ^= b; for (int i = 0; i < 8; i++) crc = (crc >> 1) ^ (0xedb88320u & (uint)-(int)(crc & 1)); }
        return ~crc;
    }
    internal static string Validate(byte[] b)
    {
        if (b == null || b.Length < 24 || b.Length > MandiGalleryStorage.MaxBytes) return null;
        try {
            if (b.AsSpan(0, 8).SequenceEqual(new byte[] {137,80,78,71,13,10,26,10})) return Png(b, false, out _) ? "image/png" : null;
            if (b[0] == 255 && b[1] == 216) return Jpeg(b) ? "image/jpeg" : null;
        } catch (Exception e) when (e is InvalidDataException || e is IOException || e is OverflowException || e is ArgumentException) { }
        return null;
    }
    internal static (string Type, byte[] Preview) Prepare(byte[] b)
    {
        if (b == null || b.Length < 24 || b.Length > MandiGalleryStorage.MaxBytes) return (null,null);
        bool jpeg = b[0] == 255 && b[1] == 216;
        bool png = b.AsSpan(0,8).SequenceEqual(new byte[] {137,80,78,71,13,10,26,10});
        if (!jpeg && !png) return (null,null);
        var slots = jpeg ? JpegSlots : PngPrepareSlots;
        if (!slots.Wait(0))
        {
            if (jpeg) throw new JpegBusyException();
            throw new MandiGalleryStorage.MediaBusyException();
        }
        try {
            var result = MandiMediaWorker.Run(b, true);
            if(result.Type != null && result.Preview != null)
            {
                MandiMediaReadValidation.Remember(b,result.Type);
                MandiMediaReadValidation.Remember(result.Preview,"image/png");
            }
            return result;
        }
        catch (MandiGalleryStorage.MediaBusyException) when (jpeg) { throw new JpegBusyException(); }
        finally { slots.Release(); }
    }

    // This expensive decoding path is called only by the isolated child process.
    internal static (string Type, byte[] Preview) PrepareCore(byte[] b)
    {
        if (b == null || b.Length < 24 || b.Length > MandiGalleryStorage.MaxBytes) return (null,null);
        try {
            if (b.AsSpan(0,8).SequenceEqual(new byte[] {137,80,78,71,13,10,26,10}))
                return Png(b,true,out var thumb) ? ("image/png",thumb) : (null,null);
            if (b[0]==255 && b[1]==216 && Jpeg(b,out var width,out var height))
            {
                try {
                    var timer=System.Diagnostics.Stopwatch.StartNew();
                    var decoded=ImageResult.FromMemory(b,ColorComponents.RedGreenBlue);
                    MandiGalleryStorage.CheckPreparationBudget(timer);
                    if(decoded.Width!=width || decoded.Height!=height || !Size(width,height) || decoded.Data.Length < checked(width*height*3)) return (null,null);
                    int tw=Math.Max(1,width*Math.Min(256,Math.Max(width,height))/Math.Max(width,height));
                    int th=Math.Max(1,height*Math.Min(256,Math.Max(width,height))/Math.Max(width,height));
                    var pixels=new byte[tw*th*3];
                    for(int y=0;y<th;y++) for(int x=0;x<tw;x++)
                        decoded.Data.AsSpan((y*height/th*width+x*width/tw)*3,3).CopyTo(pixels.AsSpan((y*tw+x)*3,3));
                    return ("image/jpeg",EncodePng(pixels,tw,th,3));
                }
                catch(Exception ex) when(ex is InvalidDataException or IOException or NotSupportedException or ArgumentException or InvalidOperationException or IndexOutOfRangeException or OverflowException)
                { return (null,null); }
            }
        } catch (Exception e) when (e is InvalidDataException || e is IOException || e is OverflowException || e is ArgumentException) { }
        return (null,null);
    }

    internal static byte[] Thumbnail(byte[] b)
    {
        if (b == null || b.Length < 24 || b.Length > MandiGalleryStorage.MaxBytes) return null;
        if(b[0]==255 && b[1]==216) return Prepare(b).Preview;
        if(!b.AsSpan(0,8).SequenceEqual(new byte[] {137,80,78,71,13,10,26,10})) return null;
        return Prepare(b).Preview;
    }
    static bool Png(byte[] b, bool thumbnail, out byte[] result)
    {
        var timer=System.Diagnostics.Stopwatch.StartNew();
        result=null; bool transparent=false;
        int p = 8, w = 0, h = 0, depth = 0, channels = 0, color = 0, interlace = 0, palette = 0;
        bool header = false, data = false, endedData = false, end = false;
        using var idat = new MemoryStream();
        while (p <= b.Length - 12) {
            if (thumbnail) MandiGalleryStorage.CheckPreparationBudget(timer);
            uint size = U32(b.AsSpan(p,4));
            if (size > (uint)(b.Length-p-12)) return false;
            int n = (int)size; var type = b.AsSpan(p+4,4); var payload = b.AsSpan(p+8,n);
            if (Crc(b.AsSpan(p+4,n+4)) != U32(b.AsSpan(p+8+n,4))) return false;
            if (!header && !type.SequenceEqual("IHDR"u8)) return false;
            if (type.SequenceEqual("IHDR"u8)) {
                if (header || n != 13) return false;
                w = checked((int)U32(payload)); h = checked((int)U32(payload[4..])); depth = payload[8]; color = payload[9]; interlace = payload[12];
                channels = color switch {0=>1,2=>3,3=>1,4=>2,6=>4,_=>0};
                if (!Size(w,h) || channels==0 || payload[10]!=0 || payload[11]!=0 || interlace>1) return false;
                if (color==0 ? depth is not (1 or 2 or 4 or 8 or 16) : color==3 ? depth is not (1 or 2 or 4 or 8) : depth is not (8 or 16)) return false;
                header=true;
            } else if (type.SequenceEqual("PLTE"u8)) {
                if (data || palette!=0 || n==0 || n%3!=0 || n>768 || color==0 || color==4) return false;
                palette=n/3; if(color==3 && palette>(1<<depth)) return false;
            } else if (type.SequenceEqual("IDAT"u8)) {
                if (endedData || (color==3 && palette==0)) return false;
                data=true; idat.Write(payload);
            } else if (type.SequenceEqual("IEND"u8)) {
                if (!data || n!=0 || p+12!=b.Length) return false;
                end=true; break;
            } else {
                // Unknown critical chunk is not supported. Ancillary chunks are bounded by the file size.
                if ((type[0]&32)==0) return false;
                if (type.SequenceEqual("tRNS"u8)) transparent=true;
                if (data) endedData=true;
            }
            p+=n+12;
        }
        if (!end || idat.Length<6) return false;
        // Only make thumbnails from formats whose colors/alpha we reproduce exactly.
        int tw=0,th=0,ty=0; byte[] small=null;
        if(thumbnail && interlace==0 && depth==8 && (color==2 || color==6) && !transparent && (w>256 || h>256)) {
            tw=Math.Max(1,w*256/Math.Max(w,h)); th=Math.Max(1,h*256/Math.Max(w,h)); small=new byte[tw*th*channels];
        }
        var compressed=idat.GetBuffer(); int compressedLength=(int)idat.Length;
        if((compressed[0]&15)!=8 || (compressed[0]>>4)>7 || ((compressed[0]<<8)|compressed[1])%31!=0 || (compressed[1]&32)!=0) return false;
        uint adlerA=1, adlerB=0;
        void Adler(byte value) { adlerA=(adlerA+value)%65521; adlerB=(adlerB+adlerA)%65521; }
        idat.Position=0;
        using var z = new ZLibStream(idat, CompressionMode.Decompress);
        // Adam7 passes; also handles normal noninterlaced scanlines.
        int[] sx={0,4,0,2,0,1,0}, sy={0,0,4,0,2,0,1}, dx={8,8,4,4,2,2,1}, dy={8,8,8,4,4,2,2};
        for(int pass=0;pass<(interlace==0?1:7);pass++) {
            int pw=interlace==0?w:(w<=sx[pass]?0:(w-sx[pass]+dx[pass]-1)/dx[pass]);
            int ph=interlace==0?h:(h<=sy[pass]?0:(h-sy[pass]+dy[pass]-1)/dy[pass]);
            if(pw==0 || ph==0) continue;
            int stride=(pw*channels*depth+7)/8, bpp=Math.Max(1,(channels*depth+7)/8);
            byte[] prev=new byte[stride], row=new byte[stride];
            for(int y=0;y<ph;y++) {
                if (thumbnail) MandiGalleryStorage.CheckPreparationBudget(timer);
                int f=z.ReadByte(); if(f<0 || f>4) return false;
                z.ReadExactly(row);
                Adler((byte)f); foreach(byte value in row) Adler(value);
                for(int x=0;x<stride;x++) {
                    int a=x>=bpp?row[x-bpp]:0, up=prev[x], c=x>=bpp?prev[x-bpp]:0;
                    int pred=f switch {0=>0,1=>a,2=>up,3=>(a+up)/2,4=>Paeth(a,up,c),_=>0};
                    row[x]=unchecked((byte)(row[x]+pred));
                }
                if(color==3) for(int x=0;x<pw;x++) {int bit=x*depth; if(((row[bit/8]>>(8-depth-bit%8))&((1<<depth)-1))>=palette) return false;}
                if(small!=null && ty<th && y==ty*h/th) {
                    for(int x=0;x<tw;x++) row.AsSpan(x*w/tw*channels,channels).CopyTo(small.AsSpan((ty*tw+x)*channels,channels));
                    ty++;
                }
                (prev,row)=(row,prev);
            }
        }
        if(z.ReadByte()!=-1 || ((adlerB<<16)|adlerA)!=U32(compressed.AsSpan(compressedLength-4,4))) return false;
        if(small!=null && ty==th) result=EncodePng(small,tw,th,channels);
        return true;
    }
    static byte[] EncodePng(byte[] pixels,int w,int h,int channels)
    {
        using var output=new MemoryStream(); output.Write(new byte[]{137,80,78,71,13,10,26,10});
        void Chunk(ReadOnlySpan<byte> name,ReadOnlySpan<byte> data) {
            Span<byte> n=stackalloc byte[4]; BinaryPrimitives.WriteUInt32BigEndian(n,(uint)data.Length); output.Write(n);
            byte[] combined=new byte[4+data.Length]; name.CopyTo(combined); data.CopyTo(combined.AsSpan(4)); output.Write(combined);
            BinaryPrimitives.WriteUInt32BigEndian(n,Crc(combined)); output.Write(n);
        }
        byte[] header=new byte[13]; BinaryPrimitives.WriteUInt32BigEndian(header,(uint)w); BinaryPrimitives.WriteUInt32BigEndian(header.AsSpan(4),(uint)h); header[8]=8;header[9]=(byte)(channels==3?2:6); Chunk("IHDR"u8,header);
        // Filter each row before compression. Flat or repeated colors otherwise
        // can produce a thumbnail larger than an already optimized source PNG.
        using var compressed=new MemoryStream();
        using(var z=new ZLibStream(compressed,CompressionLevel.SmallestSize,true)) {
            int stride=w*channels;
            var sub=new byte[stride];
            var up=new byte[stride];
            for(int y=0;y<h;y++) {
                var row=pixels.AsSpan(y*stride,stride);
                int rawScore=0,subScore=0,upScore=0;
                for(int x=0;x<stride;x++) {
                    byte left=x>=channels?row[x-channels]:(byte)0;
                    byte above=y>0?pixels[(y-1)*stride+x]:(byte)0;
                    sub[x]=unchecked((byte)(row[x]-left));
                    up[x]=unchecked((byte)(row[x]-above));
                    rawScore+=Math.Abs((int)unchecked((sbyte)row[x]));
                    subScore+=Math.Abs((int)unchecked((sbyte)sub[x]));
                    upScore+=Math.Abs((int)unchecked((sbyte)up[x]));
                }
                if(subScore<rawScore && subScore<=upScore) {z.WriteByte(1);z.Write(sub);}
                else if(upScore<rawScore) {z.WriteByte(2);z.Write(up);}
                else {z.WriteByte(0);z.Write(row);}
            }
        }
        Chunk("IDAT"u8,compressed.ToArray()); Chunk("IEND"u8,ReadOnlySpan<byte>.Empty);return output.ToArray();
    }
    static int Paeth(int a,int b,int c) {int p=a+b-c, pa=Math.Abs(p-a), pb=Math.Abs(p-b), pc=Math.Abs(p-c); return pa<=pb && pa<=pc?a:pb<=pc?b:c;}
    static bool Jpeg(byte[] b) => Jpeg(b,out _,out _);
    static bool Jpeg(byte[] b,out int width,out int height)
    {
        width=height=0; int scans=0, frameComponents=0; bool progressive=false;
        Span<bool> componentIds=stackalloc bool[256]; componentIds.Clear();
        int p=2; bool frame=false, scan=false, inScan=false, hasEntropy=false, quant=false, huffman=false;
        while(p<b.Length) {
            if(inScan) {
                if(b[p++]!=255) {hasEntropy=true;continue;}
                if(p>=b.Length) return false;
                if(b[p]==0) {p++;hasEntropy=true;continue;}
                if(b[p]>=208 && b[p]<=215) {p++;continue;}
                if(!hasEntropy) return false;
                p--; inScan=false;
            }
            if(b[p++]!=255) return false;
            while(p<b.Length && b[p]==255)p++;
            if(p>=b.Length) return false;
            int marker=b[p++];
            if(marker==217) return frame && scan && p==b.Length;
            if(marker==0 || marker==216 || marker==1 || (marker>=208 && marker<=215) || p>b.Length-2) return false;
            int len=U16(b.AsSpan(p,2)); if(len<2 || len>b.Length-p) return false;
            if(marker is 192 or 193 or 194) {
                if(frame || len<11 || b[p+2]!=8) return false;
                int c=b[p+7]; if(c is not (1 or 3 or 4) || len!=8+3*c || !Size(U16(b.AsSpan(p+5,2)),U16(b.AsSpan(p+3,2)))) return false;
                width=U16(b.AsSpan(p+5,2));height=U16(b.AsSpan(p+3,2));
                frameComponents=c; progressive=marker==194;
                int blocks=0;
                for(int i=0;i<c;i++) {
                    int offset=p+8+3*i, id=b[offset], sampling=b[offset+1];
                    int h=sampling>>4, v=sampling&15;
                    if(componentIds[id] || h<1 || h>4 || v<1 || v>4 || b[offset+2]>3) return false;
                    componentIds[id]=true; blocks+=h*v;
                }
                if(blocks>10) return false;
                frame=true;
            } else if(marker==218) {
                if(!frame || !quant || !huffman || len<8 || b[p+2]<1 || len!=6+2*b[p+2]) return false;
                int ns=b[p+2]; if(ns>frameComponents || ns>4) return false;
                for(int i=0;i<ns;i++) {
                    int offset=p+3+2*i, id=b[offset], tables=b[offset+1];
                    if(!componentIds[id] || (tables>>4)>3 || (tables&15)>3) return false;
                    for(int j=0;j<i;j++) if(b[p+3+2*j]==id) return false;
                }
                int ss=b[p+len-3], se=b[p+len-2], ah=b[p+len-1]>>4, al=b[p+len-1]&15;
                if(progressive) {
                    if(ss>se || se>63 || (ss==0 && se!=0) || (ss>0 && ns!=1) || ah>13 || al>13 || (ah!=0 && ah!=al+1)) return false;
                } else if(ss!=0 || se!=63 || ah!=0 || al!=0) return false;
                if(++scans>64) return false;
                scan=true; inScan=true;hasEntropy=false;
            } else if(marker==219) {
                int q=p+2; while(q<p+len) {int precision=b[q]>>4; if(precision>1 || (b[q]&15)>3) return false; q+=1+64*(precision+1);}
                if(q!=p+len || len<67) return false; quant=true;
            } else if(marker==196) {
                int q=p+2; while(q<p+len) { if(q+17>p+len || (b[q]>>4)>1 || (b[q]&15)>3) return false; int count=0, available=1; for(int k=1;k<=16;k++) { available=available*2-b[q+k]; if(available<0) return false; count+=b[q+k]; } if(count<1 || count>256) return false; q+=17+count; }
                if(q!=p+len || len<20) return false; huffman=true;
            } else if(marker>=192 && marker<=207) return false;
            p+=len;
        }
        return false;
    }
}
