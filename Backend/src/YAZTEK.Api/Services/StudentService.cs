using System.Text.RegularExpressions;
using YAZTEK.API.DTOs;
using YAZTEK.API.Entities;
using YAZTEK.API.Repositories;

namespace YAZTEK.API.Services;

public class StudentService : IStudentService
{
    private readonly IStudentRepository _repository;

    public StudentService(IStudentRepository repository)
    {
        _repository = repository;
    }

    public async Task<IEnumerable<StudentDto>> GetAllStudentsAsync(int mentorId)
    {
        var students = await _repository.GetAllAsync(mentorId);
        return students.Select(MapToDto);
    }

    public async Task<StudentDto?> GetStudentByIdAsync(int id, int? mentorId = null)
    {
        var student = await _repository.GetByIdAsync(id, mentorId);
        return student is null ? null : MapToDto(student);
    }

    public async Task<StudentDto> AddStudentAsync(CreateStudentDto dto, int mentorId)
    {
        var gradeLevel = dto.GradeLevel > 0 ? dto.GradeLevel : ExtractGradeLevel(dto.ClassName);

        var student = new Student
        {
            MentorId = mentorId,
            FirstName = dto.FirstName.Trim(),
            LastName = dto.LastName.Trim(),
            StudentNumber = dto.StudentNumber.Trim(),
            GradeLevel = gradeLevel,
            ClassName = string.IsNullOrWhiteSpace(dto.ClassName) ? $"{gradeLevel}-A" : dto.ClassName.Trim(),
            Age = dto.Age,
            MentorNote = string.IsNullOrWhiteSpace(dto.MentorNote)
                ? "Henüz değerlendirme yapılmadı."
                : dto.MentorNote.Trim(),
            ReportSharePermission = true,
            AssignedTextIds = string.Empty,
            PracticeWords = string.Empty,
            LoginPin = GeneratePin(),
            CreatedAt = DateTime.UtcNow
        };

        await _repository.AddAsync(student);
        await _repository.SaveChangesAsync();

        return MapToDto(student);
    }

    public async Task UpdateStudentAsync(int id, CreateStudentDto dto, int mentorId)
    {
        var student = await _repository.GetByIdAsync(id, mentorId);
        if (student is null)
            throw new Exception("Öğrenci bulunamadı.");

        var gradeLevel = dto.GradeLevel > 0 ? dto.GradeLevel : ExtractGradeLevel(dto.ClassName);

        student.FirstName = dto.FirstName.Trim();
        student.LastName = dto.LastName.Trim();
        student.StudentNumber = dto.StudentNumber.Trim();
        student.GradeLevel = gradeLevel;
        student.ClassName = string.IsNullOrWhiteSpace(dto.ClassName) ? student.ClassName : dto.ClassName.Trim();
        student.Age = dto.Age;

        if (!string.IsNullOrWhiteSpace(dto.MentorNote))
            student.MentorNote = dto.MentorNote.Trim();

        await _repository.SaveChangesAsync();
    }

    public async Task DeleteStudentAsync(int id, int mentorId)
    {
        var student = await _repository.GetByIdAsync(id, mentorId);
        if (student is null)
            throw new Exception("Öğrenci bulunamadı.");

        _repository.Remove(student);
        await _repository.SaveChangesAsync();
    }

    public async Task<StudentDto?> UpdateMentorNoteAsync(int id, string mentorNote, int mentorId)
    {
        var student = await _repository.GetByIdAsync(id, mentorId);
        if (student is null) return null;

        student.MentorNote = mentorNote.Trim();
        await _repository.SaveChangesAsync();

        return MapToDto(student);
    }

    public async Task<StudentDto?> UpdateReportSharePermissionAsync(int id, bool reportSharePermission, int mentorId)
    {
        var student = await _repository.GetByIdAsync(id, mentorId);
        if (student is null) return null;

        student.ReportSharePermission = reportSharePermission;
        await _repository.SaveChangesAsync();

        return MapToDto(student);
    }

    public async Task<StudentDto?> UpdateAssignedTextsAsync(int id, List<int> assignedTextIds, int mentorId)
    {
        var student = await _repository.GetByIdAsync(id, mentorId);
        if (student is null) return null;

        var cleaned = (assignedTextIds ?? new List<int>())
            .Where(x => x > 0)
            .Distinct()
            .ToList();

        student.AssignedTextIds = string.Join(",", cleaned);
        await _repository.SaveChangesAsync();

        return MapToDto(student);
    }

    public async Task<List<StudentDto>?> AssignTextAsync(int mentorId, int textId, int[]? studentIds, string? className)
    {
        var students = await _repository.GetAllAsync(mentorId, studentIds);
        if (className is not null)
            students = students.Where(student => string.Equals(GetClassName(student), className, StringComparison.OrdinalIgnoreCase)).ToList();
        if (students.Count == 0 || (studentIds is not null && students.Count != studentIds.Length))
            return null;

        foreach (var student in students)
        {
            var assignedIds = ParseIntList(student.AssignedTextIds);
            if (!assignedIds.Contains(textId))
                assignedIds.Add(textId);
            student.AssignedTextIds = string.Join(",", assignedIds);
        }

        await _repository.SaveChangesAsync();
        return students.Select(MapToDto).ToList();
    }

    public async Task<StudentDto?> UpdatePracticeWordsAsync(int id, List<string> practiceWords, int mentorId)
    {
        var student = await _repository.GetByIdAsync(id, mentorId);
        if (student is null) return null;

        var cleaned = (practiceWords ?? new List<string>())
            .Select(w => w.Trim())
            .Where(w => !string.IsNullOrWhiteSpace(w))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        student.PracticeWords = string.Join(",", cleaned);
        await _repository.SaveChangesAsync();

        return MapToDto(student);
    }

    public async Task<StudentDto?> RegeneratePinAsync(int id, int mentorId)
    {
        var student = await _repository.GetByIdAsync(id, mentorId);
        if (student is null) return null;

        var previous = student.LoginPin;
        var nextPin = GeneratePin();
        if (nextPin == previous)
            nextPin = GeneratePin();

        student.LoginPin = nextPin;
        await _repository.SaveChangesAsync();

        return MapToDto(student);
    }

    private static string GeneratePin() => Random.Shared.Next(1000, 10000).ToString();

    private static string GetClassName(Student student) =>
        string.IsNullOrWhiteSpace(student.ClassName)
            ? $"{(student.GradeLevel == 0 ? 3 : student.GradeLevel)}-A"
            : student.ClassName.Trim();

    private static int ExtractGradeLevel(string? className)
    {
        if (string.IsNullOrWhiteSpace(className)) return 3;
        var match = Regex.Match(className, @"\d+");
        return match.Success && int.TryParse(match.Value, out var grade) ? Math.Clamp(grade, 1, 12) : 3;
    }

    private static List<int> ParseIntList(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return new List<int>();
        var list = new List<int>();
        foreach (var part in raw.Split(',', StringSplitOptions.RemoveEmptyEntries))
        {
            if (int.TryParse(part.Trim(), out var value) && value > 0 && !list.Contains(value))
                list.Add(value);
        }
        return list;
    }

    private static List<string> ParseStringList(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return new List<string>();
        return raw.Split(',', StringSplitOptions.RemoveEmptyEntries)
            .Select(w => w.Trim())
            .Where(w => !string.IsNullOrWhiteSpace(w))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private static StudentDto MapToDto(Student s) => new()
    {
        Id = s.Id,
        FirstName = s.FirstName ?? string.Empty,
        LastName = s.LastName ?? string.Empty,
        StudentNumber = s.StudentNumber ?? string.Empty,
        GradeLevel = s.GradeLevel,
        ClassName = GetClassName(s),
        Age = s.Age,
        MentorNote = s.MentorNote ?? string.Empty,
        ReportSharePermission = s.ReportSharePermission,
        LoginPin = string.IsNullOrWhiteSpace(s.LoginPin) ? "1234" : s.LoginPin,
        AssignedTextIds = ParseIntList(s.AssignedTextIds),
        PracticeWords = ParseStringList(s.PracticeWords),
        CreatedAt = s.CreatedAt
    };
}
