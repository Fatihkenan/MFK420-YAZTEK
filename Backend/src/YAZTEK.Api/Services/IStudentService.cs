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
}