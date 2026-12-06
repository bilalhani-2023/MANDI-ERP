using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using ManagerServer;
using ManagerServer.Model;
using ManagerServer.Helpers;
using Microsoft.AspNetCore.Http;

namespace ManagerServer.Authentication
{
    public class UserResolutionMiddleware
    {
        private readonly RequestDelegate _next;

        public UserResolutionMiddleware(RequestDelegate next)
        {
            _next = next;
        }

        public async Task InvokeAsync(HttpContext context)
        {
            var user = await ResolveUserAsync(context);
            if (user != null)
            {
                context.SetManagerUser(user);
            }

            await _next(context);
        }

        internal static bool TryParseBasic(string header, out string username, out string password)
        {
            username = password = null;
            if (string.IsNullOrWhiteSpace(header) || header.Length > 16384 ||
                !System.Net.Http.Headers.AuthenticationHeaderValue.TryParse(header, out var value) ||
                !string.Equals(value.Scheme, "Basic", StringComparison.OrdinalIgnoreCase) ||
                string.IsNullOrEmpty(value.Parameter)) return false;
            try
            {
                var decoded = new System.Text.UTF8Encoding(false, true).GetString(Convert.FromBase64String(value.Parameter));
                int separator = decoded.IndexOf(':');
                if (separator <= 0) return false;
                username = decoded[..separator];
                password = decoded[(separator + 1)..];
                return true;
            }
            catch (Exception ex) when (ex is FormatException or System.Text.DecoderFallbackException) { return false; }
        }

        private static async Task<UserRecord> ResolveUserAsync(HttpContext context)
        {
            if (Edition.IsDesktop)
            {
                return ApplicationData.Instance.Users.GetDesktopUser();
            }

            if (context.Request.Cookies["session"] != null)
            {
                var session = context.Request.Cookies["session"].ToString();
                if (!string.IsNullOrWhiteSpace(session))
                {
                    var userRecord = await ManagerServer.ApplicationData.Instance.Users.GetBySessionAsync(session);
                    if (userRecord != null)
                    {
                        return userRecord;
                    }                    
                }
            }

            if (TryParseBasic(context.Request.Headers["Authorization"].ToString(), out var username, out var password))
            {
                var record = await ApplicationData.Instance.Users.GetByUsernameAsync(username);
                if (record != null && record.Verify(password, null)) return record;
            }

            return null;
        }
    }
}
