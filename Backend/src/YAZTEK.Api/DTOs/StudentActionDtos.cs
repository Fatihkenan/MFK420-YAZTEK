namespace YAZTEK.API.DTOs;

public class UpdateReportPermissionDto
{
    public bool ReportSharePermission { get; set; }
}

public class UpdateAssignedTextsDto
{
    public List<int> AssignedTextIds { get; set; } = new();
}

public class UpdatePracticeWordsDto
{
    public List<string> PracticeWords { get; set; } = new();
}