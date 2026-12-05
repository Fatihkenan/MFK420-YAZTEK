namespace YAZTEK.API.DTOs
{
    public class ReadingAnalysisRequestDto
    {
        public IFormFile? Audio { get; set; }
        public string ReferenceText { get; set; } = string.Empty;
        public string? TextId { get; set; }
        public string? StudentId { get; set; }
        public bool Consent { get; set; }
    }
}