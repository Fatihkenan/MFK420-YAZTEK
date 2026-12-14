using YAZTEK.API.DTOs;

namespace YAZTEK.API.Services;

public interface IStudentService
{
    Task<IEnumerable<StudentDto>> GetAllStudentsAsync(int mentorId);
    Task<StudentDto?> GetStudentByIdAsync(int id, int? mentorId = null);
    Task<StudentDto> AddStudentAsync(CreateStudentDto createStudentDto, int mentorId);
    Task UpdateStudentAsync(int id, CreateStudentDto updateStudentDto, int mentorId);
    Task DeleteStudentAsync(int id, int mentorId);
    Task<StudentDto?> UpdateMentorNoteAsync(int id, string mentorNote, int mentorId);
    Task<StudentDto?> UpdateReportSharePermissionAsync(int id, bool reportSharePermission, int mentorId);
    Task<StudentDto?> UpdateAssignedTextsAsync(int id, List<int> assignedTextIds, int mentorId);
    Task<List<StudentDto>?> AssignTextAsync(int mentorId, int textId, int[]? studentIds, string? className);
    Task<StudentDto?> UpdatePracticeWordsAsync(int id, List<string> practiceWords, int mentorId);
    Task<StudentDto?> RegeneratePinAsync(int id, int mentorId);
}
