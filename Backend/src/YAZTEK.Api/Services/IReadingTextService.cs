using YAZTEK.API.DTOs;

namespace YAZTEK.API.Services
{
    public interface IReadingTextService
    {
        Task<List<ReadingTextDto>> GetAllAsync(int? gradeLevel = null);
        Task<ReadingTextDto?> GetByIdAsync(int id);
        Task<ReadingTextDto> CreateAsync(CreateReadingTextDto dto);
        Task<bool> UpdateAsync(int id, CreateReadingTextDto dto);
        Task<bool> DeleteAsync(int id);
    }
}