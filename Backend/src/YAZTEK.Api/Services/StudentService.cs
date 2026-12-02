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

    public async Task<IEnumerable<StudentDto>> GetAllStudentsAsync()
    {
        var students = await _repository.GetAllAsync();
        return students.Select(MapToDto);
    }

    public async Task<StudentDto?> GetStudentByIdAsync(int id)
    {
        var student = await _repository.GetByIdAsync(id);
        return student is null ? null : MapToDto(student);
    }

    public async Task<StudentDto> AddStudentAsync(CreateStudentDto dto)
    {
        var gradeLevel = dto.GradeLevel > 0 ? dto.GradeLevel : ExtractGradeLevel(dto.ClassName);

        var student = new Student
        {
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
            CreatedAt = DateTime.UtcNow
        };

        await _repository.AddAsync(student);
        await _repository.SaveChangesAsync();

        return MapToDto(student);
    }

    public async Task UpdateStudentAsync(int id, CreateStudentDto dto)
    {
        var student = await _repository.GetByIdAsync(id);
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

        _repository.Update(student);
        await _repository.SaveChangesAsync();
    }

    public async Task DeleteStudentAsync(int id)
    {
        var student = await _repository.GetByIdAsync(id);
        if (student is null)
            throw new Exception("Öğrenci bulunamadı.");

        _repository.Remove(student);
        await _repository.SaveChangesAsync();
    }

    public async Task<StudentDto?> UpdateMentorNoteAsync(int id, string mentorNote)
    {
        var student = await _repository.GetByIdAsync(id);
        if (student is null) return null;

        student.MentorNote = mentorNote.Trim();
        _repository.Update(student);
        await _repository.SaveChangesAsync();

        return MapToDto(student);
    }

    private static int ExtractGradeLevel(string? className)
    {
        if (string.IsNullOrWhiteSpace(className)) return 3;
        var match = Regex.Match(className, @"\d+");
        return match.Success && int.TryParse(match.Value, out var grade) ? Math.Clamp(grade, 1, 12) : 3;
    }

    private static StudentDto MapToDto(Student s) => new()
    {
        Id = s.Id,
        FirstName = s.FirstName ?? string.Empty,
        LastName = s.LastName ?? string.Empty,
        StudentNumber = s.StudentNumber ?? string.Empty,
        GradeLevel = s.GradeLevel,
        ClassName = s.ClassName ?? string.Empty,
        Age = s.Age,
        MentorNote = s.MentorNote ?? string.Empty,
        ReportSharePermission = s.ReportSharePermission,
        CreatedAt = s.CreatedAt
    };
}