using System.Globalization;
using System.Threading;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal sealed class ExamPublicationSession : IDisposable
{
    internal const long FileLimit = 43L * 1024 * 1024;
    internal sealed record Offering(long Id, string Year, string Name, string Code, string Authority, string Attempt,
        string Department, string Programme, string Batch, string Regulation, string Term);

    private readonly HttpClient client;
    private readonly JavaScriptSerializer json = new();
    private string? route;

    internal ExamPublicationSession(string apiAddress)
    {
        Uri root = HostedExamWorkspace.WorkspaceUri(apiAddress, ".");
        if (!root.AbsolutePath.TrimEnd('/').EndsWith("/api", StringComparison.OrdinalIgnoreCase))
            root = new Uri(root, "api/");
        client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, CookieContainer = new CookieContainer() })
            { BaseAddress = root, Timeout = TimeSpan.FromSeconds(90) };
    }

    internal async Task<bool> ConnectAsync(string schoolCode, string user, string password, Offering offering)
    {
        using var credentials = Body(new
        {
            school_code = schoolCode.Trim().ToUpperInvariant(), username = user.Trim(), password, remember_device = false
        });
        var login = await JsonAsync(HttpMethod.Post, "auth/login", credentials).ConfigureAwait(false);
        if (Text(login, "role") != "admin")
            throw new InvalidOperationException("Sign in with an ERP administrator account.");
        if (!Text(login, "school_code").Equals(schoolCode.Trim(), StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("The ERP signed in to a different school.");

        string candidate = $"college-exam-workspace/offerings/{offering.Id.ToString(CultureInfo.InvariantCulture)}";
        var workspace = await JsonAsync(HttpMethod.Get, candidate, null).ConfigureAwait(false);
        if (!workspace.TryGetValue("offering", out var value) || value is not Dictionary<string, object> paper ||
            !new[]
            {
                ("id", offering.Id.ToString(CultureInfo.InvariantCulture)), ("academic_year", offering.Year), ("name", offering.Name),
                ("code", offering.Code), ("exam_authority", offering.Authority), ("attempt_type", offering.Attempt),
                ("department", offering.Department), ("programme", offering.Programme), ("batch", offering.Batch),
                ("regulation", offering.Regulation), ("semester", offering.Term)
            }.All(field => Text(paper, field.Item1) == field.Item2))
            throw new InvalidOperationException("The selected desktop offering does not match this ERP. Check the school and reload the offering.");

        route = candidate;
        return workspace.TryGetValue("summary", out var summaryValue) && summaryValue is Dictionary<string, object> summary &&
            int.TryParse(Text(summary, "published"), out int published) && published > 0;
    }

    internal async Task<(int Imported, int Sequence)> ImportAsync(string file)
    {
        using var stream = File.Open(file, FileMode.Open, FileAccess.Read, FileShare.Read);
        if (stream.Length == 0 || stream.Length > FileLimit)
            throw new InvalidOperationException("Choose a signed COE results file between 1 byte and 43 MB.");
        using var content = new StreamContent(stream);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        var result = await JsonAsync(HttpMethod.Post, ReadyRoute() + "/coe-results", content).ConfigureAwait(false);
        return (Number(result, "imported"), Number(result, "sequence"));
    }

    internal async Task<int> ReleaseAsync()
    {
        using var empty = Body(new Dictionary<string, object>());
        var result = await JsonAsync(HttpMethod.Post, ReadyRoute() + "/public-release", empty).ConfigureAwait(false);
        return Number(result, "sequence");
    }

    internal async Task SaveReleaseAsync(int sequence, bool privateCodes, string file)
    {
        string release = $"{ReadyRoute()}/public-release/{sequence.ToString(CultureInfo.InvariantCulture)}/{(privateCodes ? "codes" : "zip")}";
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(90));
        using var response = await client.GetAsync(release, HttpCompletionOption.ResponseHeadersRead, timeout.Token).ConfigureAwait(false);
        await EnsureSuccessAsync(response).ConfigureAwait(false);
        string? type = response.Content.Headers.ContentType?.MediaType;
        if (type != (privateCodes ? "text/csv" : "application/zip"))
            throw new InvalidOperationException("The ERP did not return the requested release file.");
        string temporary = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            using (var input = await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
            using (var output = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                var buffer = new byte[81920];
                long length = 0;
                int count;
                while ((count = await input.ReadAsync(buffer, 0, buffer.Length, timeout.Token).ConfigureAwait(false)) > 0)
                {
                    length += count;
                    if (length > FileLimit) throw new InvalidOperationException("The release download exceeds 43 MB.");
                    await output.WriteAsync(buffer, 0, count, timeout.Token).ConfigureAwait(false);
                }
                if (length == 0 || (response.Content.Headers.ContentLength is long expected && length != expected))
                    throw new InvalidOperationException("The ERP returned an incomplete release file.");
            }
            if (File.Exists(file)) File.Replace(temporary, file, null);
            else File.Move(temporary, file);
        }
        finally
        {
            if (File.Exists(temporary)) File.Delete(temporary);
        }
    }

    internal async Task SignOutAsync()
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "auth/logout");
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(4));
        using var response = await client.SendAsync(request, timeout.Token).ConfigureAwait(false);
    }

    private string ReadyRoute() => route ?? throw new InvalidOperationException("Sign in and verify the exam offering first.");

    private async Task<Dictionary<string, object>> JsonAsync(HttpMethod method, string path, HttpContent? body)
    {
        using var request = new HttpRequestMessage(method, path) { Content = body };
        using var response = await client.SendAsync(request).ConfigureAwait(false);
        await EnsureSuccessAsync(response).ConfigureAwait(false);
        try
        {
            return json.Deserialize<Dictionary<string, object>>(await response.Content.ReadAsStringAsync().ConfigureAwait(false))
                ?? throw new InvalidOperationException("The ERP returned an empty response.");
        }
        catch (ArgumentException error)
        {
            throw new InvalidOperationException("The ERP returned an unexpected response. Check the API address.", error);
        }
    }

    private StringContent Body(object value) => new(json.Serialize(value), Encoding.UTF8, "application/json");

    private static async Task EnsureSuccessAsync(HttpResponseMessage response)
    {
        if (response.IsSuccessStatusCode) return;
        string fallback = $"ERP request failed (HTTP {(int)response.StatusCode}).";
        if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            fallback = "The ERP denied access. Check your administrator sign-in.";
        else if ((int)response.StatusCode is >= 300 and < 400)
            fallback = "The ERP redirected the request. Use the final HTTPS API address.";
        string detail = "";
        if (response.Content.Headers.ContentType?.MediaType == "application/json")
        {
            try
            {
                string body = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                if (body.Length < 16000 &&
                    new JavaScriptSerializer().DeserializeObject(body) is Dictionary<string, object> parsed &&
                    parsed.TryGetValue("detail", out var value) && value is string message)
                    detail = message;
            }
            catch (ArgumentException) { }
        }
        throw new InvalidOperationException(detail.Length == 0 ? fallback : detail);
    }

    private static string Text(Dictionary<string, object> values, string key) =>
        values.TryGetValue(key, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? "" : "";
    private static int Number(Dictionary<string, object> values, string key) =>
        int.TryParse(Text(values, key), NumberStyles.None, CultureInfo.InvariantCulture, out int count) ? count
            : throw new InvalidOperationException("The ERP response did not include a valid release result.");

    public void Dispose() => client.Dispose();
}
