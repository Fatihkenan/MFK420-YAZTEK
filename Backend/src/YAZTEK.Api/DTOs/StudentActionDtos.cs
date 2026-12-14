namespace YAZTEK.API.DTOs;

public class UpdateReportPermissionDto
{
    public bool ReportSharePermission { get; set; }
}

public class UpdateAssignedTextsDto
{
    public List<int> AssignedTextIds { get; set; } = new();
}

public class AssignTextDto
{
    public int TextId { get; set; }
    public List<int>? StudentIds { get; set; }
    public string? ClassName { get; set; }
}

public class UpdatePracticeWordsDto
{
    public List<string> PracticeWords { get; set; } = new();
}
