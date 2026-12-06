using System;
using System.Threading.Tasks;
using ManagerServer.Endpoints;
using Microsoft.AspNetCore.Http;

namespace ManagerServer;

// Same response contract in Debug and Release; never render exception details.
internal static class MandiHttpErrors
{
    internal static async Task Invoke(HttpContext context, Func<Task> next)
    {
        try { await next(); }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        { context.Abort(); }
        catch (Exception error) when (error is not OutOfMemoryException and not AccessViolationException)
        {
            if (context.Response.HasStarted)
            {
                Console.Error.WriteLine("[MANDI-HTTP] response-started failure type=" + error.GetType().Name);
                context.Abort();
                return;
            }
            int status = error is BadRequestException ? 400 :
                error is BadHttpRequestException request && request.StatusCode >= 400 && request.StatusCode < 500 ? request.StatusCode : 500;
            string message = error is BadRequestException rejected ? rejected.Message :
                status == 500 ? Globalization.Strings.MandiUnexpectedError : Globalization.Strings.MandiInvalidHttpRequest;
            if (status == 500)
                Console.Error.WriteLine("[MANDI-HTTP] internal failure type=" + error.GetType().Name);
            context.Response.Clear();
            context.Response.StatusCode = status;
            context.Response.ContentType = "text/plain; charset=utf-8";
            context.Response.Headers["Cache-Control"] = "no-store";
            context.Response.Headers["X-Content-Type-Options"] = "nosniff";
            await context.Response.WriteAsync(message, context.RequestAborted);
        }
    }
}
