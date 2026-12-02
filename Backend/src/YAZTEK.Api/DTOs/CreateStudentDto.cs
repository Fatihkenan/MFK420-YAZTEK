namespace YAZTEK.API.DTOs;

public class CreateStudentDto
{
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string StudentNumber { get; set; } = string.Empty;
    public int GradeLevel { get; set; }
    public string ClassName { get; set; } = string.Empty;
    public int Age { get; set; } = 9;
    public string? MentorNote { get; set; }
}