namespace YAZTEK.API.Entities
{
    public class ReadingAnalysis
    {
        public int Id { get; set; }
        public int? StudentId { get; set; }
        public string StudentKey { get; set; } = string.Empty;
        public int? ReadingTextId { get; set; }
        public string TextKey { get; set; } = string.Empty;
        public string ReferenceText { get; set; } = string.Empty;
        public string Transcript { get; set; } = string.Empty;
        public double DurationSeconds { get; set; }
        public double? AccuracyPercent { get; set; }
        public double? CorrectWordsPerMinute { get; set; }
        public int CorrectCount { get; set; }
        public int ErrorCount { get; set; }
        public int MissingCount { get; set; }
        public int ExtraCount { get; set; }
        public int RepeatCount { get; set; }
        public int PauseCount { get; set; }
        public int UncertainCount { get; set; }
        public string ModelId { get; set; } = string.Empty;
        public string RawResultJson { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}