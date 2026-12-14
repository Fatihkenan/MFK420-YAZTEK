using YAZTEK.API.DTOs;

namespace YAZTEK.API.Services
{
    public interface IReadingTextService
    {
        Task<List<ReadingTextDto>> GetAllAsync(int? gradeLevel = null, int? mentorId = null);
        Task<List<ReadingTextDto>> GetByIdsAsync(IEnumerable<int> ids, int? gradeLevel = null);
        Task<ReadingTextDto?> GetByIdAsync(int id, int? mentorId = null);
        Task<ReadingTextDto> CreateAsync(CreateReadingTextDto dto, int? mentorId = null);
        Task<bool> UpdateAsync(int id, CreateReadingTextDto dto, int? mentorId = null);
        Task<bool> DeleteAsync(int id, int? mentorId = null);
    }
}