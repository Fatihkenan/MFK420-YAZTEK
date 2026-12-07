namespace YAZTEK.API.DTOs;

public class StudentDto
{
    public int Id { get; set; }
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string FullName => $"{FirstName} {LastName}".Trim();
    public string StudentNumber { get; set; } = string.Empty;
    public int GradeLevel { get; set; }
    public string ClassName { get; set; } = string.Empty;
    public int Age { get; set; }
    public string MentorNote { get; set; } = string.Empty;
    public bool ReportSharePermission { get; set; }
    public string LoginPin { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public List<int> AssignedTextIds { get; set; } = new();
    public List<string> PracticeWords { get; set; } = new();
}