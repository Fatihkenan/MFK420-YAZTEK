namespace YAZTEK.API.DTOs
{
    public class ReadingTextDto
    {
        public int Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public string Content { get; set; } = string.Empty;
        public string Level { get; set; } = "Orta";
        public string Grade { get; set; } = "3. sınıf";
        public int GradeLevel { get; set; }
        public List<string> FocusWords { get; set; } = new();
        public string MentorNote { get; set; } = string.Empty;
        public int WordCount { get; set; }
        public DateTime CreatedAt { get; set; }
    }
}