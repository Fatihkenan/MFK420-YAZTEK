namespace YAZTEK.API.DTOs;

public class CreateComprehensionAttemptDto
{
    public string StudentId { get; set; } = string.Empty;
    public string TextId { get; set; } = string.Empty;
    public string TextTitle { get; set; } = string.Empty;
    public string SourceText { get; set; } = string.Empty;
    public string IdempotencyKey { get; set; } = string.Empty;
}

public class ComprehensionQuestionDto
{
    public string Id { get; set; } = string.Empty;
    public int Order { get; set; }
    public string Skill { get; set; } = string.Empty;
    public string Type { get; set; } = "multiple_choice";
    public string Prompt { get; set; } = string.Empty;
    public List<string>? Options { get; set; }
}

public class ComprehensionAttemptResponseDto
{
    public int Id { get; set; }
    public string Status { get; set; } = "Ready";
    public string? Error { get; set; }
    public List<ComprehensionQuestionDto> Questions { get; set; } = new();
}

public class SubmitComprehensionAttemptDto
{
    public string StudentId { get; set; } = string.Empty;
    public List<ComprehensionAnswerInputDto> Answers { get; set; } = new();
}

public class ComprehensionAnswerInputDto
{
    public string QuestionId { get; set; } = string.Empty;
    public int? SelectedOptionIndex { get; set; }
    public string? TextAnswer { get; set; }
}

public class ComprehensionAnswerFeedbackDto
{
    public string QuestionId { get; set; } = string.Empty;
    public string Status { get; set; } = "Incorrect";
    public double Score { get; set; }
    public string Feedback { get; set; } = string.Empty;
    public string Explanation { get; set; } = string.Empty;
    public string? Evidence { get; set; }
    public bool EvidenceVerified { get; set; }
    public int? CorrectOptionIndex { get; set; }
}

public class ComprehensionSkillScoreDto
{
    public string Skill { get; set; } = string.Empty;
    public double Score { get; set; }
    public double Maximum { get; set; } = 1;
}

public class ComprehensionSubmitResponseDto
{
    public int AttemptId { get; set; }
    public double TotalScore { get; set; }
    public double MaxScore { get; set; } = 7;
    public bool IsFinal { get; set; } = true;
    public int ReviewRequiredCount { get; set; }
    public List<ComprehensionAnswerFeedbackDto> Answers { get; set; } = new();
    public List<ComprehensionSkillScoreDto> Skills { get; set; } = new();
}

public class ComprehensionAttemptSummaryDto
{
    public int Id { get; set; }
    public int? StudentId { get; set; }
    public string StudentKey { get; set; } = string.Empty;
    public int? ReadingTextId { get; set; }
    public string TextKey { get; set; } = string.Empty;
    public string TextTitle { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public double? TotalScore { get; set; }
    public double MaxScore { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? SubmittedAt { get; set; }
    public List<ComprehensionSkillScoreDto> Skills { get; set; } = new();
}