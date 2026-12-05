using Microsoft.EntityFrameworkCore;
using System.Net.Http.Headers;
using System.Text.Json;
using YAZTEK.API.Entities;
using YAZTEK.API.Persistence;

namespace YAZTEK.API.Services
{
    public class ReadingAnalysisService : IReadingAnalysisService
    {
        private readonly HttpClient _httpClient;
        private readonly YaztekDbContext _context;

        public ReadingAnalysisService(HttpClient httpClient, YaztekDbContext context)
        {
            _httpClient = httpClient;
            _context = context;
        }

        public async Task<ReadingAnalysisProxyResult> AnalyzeAndSaveAsync(
            IFormFile audio,
            string referenceText,
            string? textId,
            string? studentId,
            bool consent,
            CancellationToken cancellationToken)
        {
            using var form = new MultipartFormDataContent();

            await using var audioStream = audio.OpenReadStream();
            using var fileContent = new StreamContent(audioStream);

            var rawContentType = audio.ContentType?.Split(';', 2)[0].Trim().ToLowerInvariant();
            var mediaType = !string.IsNullOrWhiteSpace(rawContentType) && rawContentType.StartsWith("audio/")
                ? rawContentType
                : "audio/webm";
            fileContent.Headers.ContentType = new MediaTypeHeaderValue(mediaType);

            var fileName = string.IsNullOrWhiteSpace(audio.FileName) ? "reading.webm" : audio.FileName;
            form.Add(fileContent, "audio", fileName);
            form.Add(new StringContent(referenceText), "reference_text");
            form.Add(new StringContent(consent ? "true" : "false"), "consent");

            HttpResponseMessage response;
            try
            {
                response = await _httpClient.PostAsync("/analyze", form, cancellationToken);
            }
            catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
            {
                return new ReadingAnalysisProxyResult(
                    504,
                    JsonSerializer.Serialize(new { detail = "AI analiz servisi zaman aşımına uğradı." }));
            }
            catch (HttpRequestException)
            {
                return new ReadingAnalysisProxyResult(
                    503,
                    JsonSerializer.Serialize(new { detail = "Python AI servisine (port 8000) ulaşılamıyor. Servisin çalıştığından emin olun." }));
            }

            var responseBody = await response.Content.ReadAsStringAsync(cancellationToken);

            if (!response.IsSuccessStatusCode)
            {
                var safeBody = string.IsNullOrWhiteSpace(responseBody)
                    ? JsonSerializer.Serialize(new { detail = $"AI servisi HTTP {(int)response.StatusCode} döndürdü." })
                    : responseBody;
                return new ReadingAnalysisProxyResult((int)response.StatusCode, safeBody);
            }

            await PersistAnalysisAsync(responseBody, referenceText, textId, studentId, cancellationToken);
            return new ReadingAnalysisProxyResult(200, responseBody);
        }

        public async Task<List<ReadingAnalysis>> GetRecentAsync(string? studentKey = null)
        {
            var query = _context.ReadingAnalyses.AsNoTracking().AsQueryable();

            if (!string.IsNullOrWhiteSpace(studentKey))
            {
                var trimmed = studentKey.Trim();
                query = query.Where(x => x.StudentKey == trimmed);
            }

            return await query
                .OrderByDescending(x => x.CreatedAt)
                .Take(50)
                .ToListAsync();
        }

        private async Task PersistAnalysisAsync(
            string rawJson,
            string referenceText,
            string? textId,
            string? studentId,
            CancellationToken cancellationToken)
        {
            using var doc = JsonDocument.Parse(rawJson);
            var root = doc.RootElement;
            var hasCounts = root.TryGetProperty("counts", out var counts) && counts.ValueKind == JsonValueKind.Object;

            var entity = new ReadingAnalysis
            {
                StudentId = int.TryParse(studentId, out var parsedStudentId) ? parsedStudentId : null,
                StudentKey = studentId?.Trim() ?? string.Empty,
                ReadingTextId = int.TryParse(textId, out var parsedTextId) ? parsedTextId : null,
                TextKey = textId?.Trim() ?? string.Empty,
                ReferenceText = referenceText,
                Transcript = GetString(root, "transcript"),
                DurationSeconds = GetDouble(root, "durationSeconds") ?? 0,
                AccuracyPercent = GetDouble(root, "accuracyPercent"),
                CorrectWordsPerMinute = GetDouble(root, "correctWordsPerMinute"),
                CorrectCount = hasCounts ? GetInt(counts, "correct") : 0,
                ErrorCount = hasCounts ? GetInt(counts, "errors") : 0,
                MissingCount = hasCounts ? GetInt(counts, "missing") : 0,
                ExtraCount = hasCounts ? GetInt(counts, "extra") : 0,
                RepeatCount = hasCounts ? GetInt(counts, "repeats") : 0,
                PauseCount = hasCounts ? GetInt(counts, "pauses") : 0,
                UncertainCount = hasCounts ? GetInt(counts, "uncertain") : 0,
                ModelId = GetString(root, "modelId"),
                RawResultJson = rawJson,
                CreatedAt = DateTime.UtcNow
            };

            _context.ReadingAnalyses.Add(entity);
            await _context.SaveChangesAsync(cancellationToken);
        }

        private static string GetString(JsonElement element, string name) =>
            element.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.String
                ? prop.GetString() ?? string.Empty
                : string.Empty;

        private static double? GetDouble(JsonElement element, string name) =>
            element.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.Number
                ? prop.GetDouble()
                : null;

        private static int GetInt(JsonElement element, string name) =>
            element.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.Number
                ? prop.GetInt32()
                : 0;
    }
}