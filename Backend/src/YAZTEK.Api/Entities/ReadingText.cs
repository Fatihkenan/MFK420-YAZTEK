namespace YAZTEK.API.Entities
{
    public class ReadingText
    {
        public int Id { get; set; }
        public int? MentorId { get; set; }
        public string Title { get; set; } = string.Empty;
        public string Content { get; set; } = string.Empty;
        public string Level { get; set; } = "Orta";
        public string Grade { get; set; } = "3. sınıf";
        public int GradeLevel { get; set; } = 3;
        public string FocusWords { get; set; } = string.Empty;
        public string MentorNote { get; set; } = string.Empty;
        public int WordCount { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}