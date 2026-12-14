namespace YAZTEK.API.Entities
{
    public class Student
    {
        public int Id { get; set; }
        public int? MentorId { get; set; }
        public string FirstName { get; set; } = string.Empty;
        public string LastName { get; set; } = string.Empty;
        public string StudentNumber { get; set; } = string.Empty;
        public int GradeLevel { get; set; }
        public string ClassName { get; set; } = string.Empty;
        public int Age { get; set; }
        public string MentorNote { get; set; } = "Henüz değerlendirme yapılmadı.";
        public bool ReportSharePermission { get; set; } = true;
        public string AssignedTextIds { get; set; } = string.Empty;
        public string PracticeWords { get; set; } = string.Empty;
        public string LoginPin { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}
