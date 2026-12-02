using YAZTEK.API.Entities;

namespace YAZTEK.API.Repositories
{
    public interface IReadingTextRepository
    {
        Task<List<ReadingText>> GetAllAsync(int? gradeLevel = null);
        Task<ReadingText?> GetByIdAsync(int id);
        Task<ReadingText> AddAsync(ReadingText readingText);
        Task UpdateAsync(ReadingText readingText);
        Task DeleteAsync(ReadingText readingText);
    }
}