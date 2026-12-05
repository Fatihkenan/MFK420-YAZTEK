using YAZTEK.API.Entities;

namespace YAZTEK.API.Services
{
    public record ReadingAnalysisProxyResult(int StatusCode, string JsonBody);

    public interface IReadingAnalysisService
    {
        Task<ReadingAnalysisProxyResult> AnalyzeAndSaveAsync(
            IFormFile audio,
            string referenceText,
            string? textId,
            string? studentId,
            bool consent,
            CancellationToken cancellationToken);

        Task<List<ReadingAnalysis>> GetRecentAsync(string? studentKey = null);
    }
}