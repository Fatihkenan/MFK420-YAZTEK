using YAZTEK.API.DTOs;

namespace YAZTEK.API.Services;

public interface IComprehensionService
{
    Task<ComprehensionAttemptResponseDto> CreateAttemptAsync(CreateComprehensionAttemptDto dto, CancellationToken cancellationToken = default);
    Task<ComprehensionSubmitResponseDto?> SubmitAttemptAsync(int attemptId, SubmitComprehensionAttemptDto dto, CancellationToken cancellationToken = default);
    Task<List<ComprehensionAttemptSummaryDto>> GetRecentAttemptsAsync(string? studentKey = null, CancellationToken cancellationToken = default);
}