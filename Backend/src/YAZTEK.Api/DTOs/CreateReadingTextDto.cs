namespace YAZTEK.API.DTOs
{
    public class CreateReadingTextDto
    {
        public string Title { get; set; } = string.Empty;
        public string Content { get; set; } = string.Empty;
        public int GradeLevel { get; set; }
    }
}