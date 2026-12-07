using YAZTEK.API.DTOs;

namespace YAZTEK.API.Services;

public interface IStudentService
{
    Task<IEnumerable<StudentDto>> GetAllStudentsAsync();
    Task<StudentDto?> GetStudentByIdAsync(int id);
    Task<StudentDto> AddStudentAsync(CreateStudentDto createStudentDto);
    Task UpdateStudentAsync(int id, CreateStudentDto updateStudentDto);
    Task DeleteStudentAsync(int id);
    Task<StudentDto?> UpdateMentorNoteAsync(int id, string mentorNote);
    Task<StudentDto?> UpdateReportSharePermissionAsync(int id, bool reportSharePermission);
    Task<StudentDto?> UpdateAssignedTextsAsync(int id, List<int> assignedTextIds);
    Task<StudentDto?> UpdatePracticeWordsAsync(int id, List<string> practiceWords);
    Task<StudentDto?> RegeneratePinAsync(int id);
}