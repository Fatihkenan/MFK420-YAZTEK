namespace YAZTEK.API.Entities;

public class ComprehensionAttempt
{
    public int Id { get; set; }
    public string IdempotencyKey { get; set; } = string.Empty;
    public int? StudentId { get; set; }
    public string StudentKey { get; set; } = string.Empty;
    public int? ReadingTextId { get; set; }
    public string TextKey { get; set; } = string.Empty;
    public string TextTitle { get; set; } = string.Empty;
    public string SourceText { get; set; } = string.Empty;
    public string Status { get; set; } = "Ready";
    public double? TotalScore { get; set; }
    public double MaxScore { get; set; } = 7;
    public bool IsFinal { get; set; }
    public int ReviewRequiredCount { get; set; }
    public string QuestionsJson { get; set; } = string.Empty;
    public string ResultJson { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? SubmittedAt { get; set; }
}