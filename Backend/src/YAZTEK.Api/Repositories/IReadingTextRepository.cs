using YAZTEK.API.Entities;

namespace YAZTEK.API.Repositories
{
    public interface IReadingTextRepository
    {
        Task<List<ReadingText>> GetAllAsync(int? gradeLevel = null, int? mentorId = null);
        Task<List<ReadingText>> GetByIdsAsync(IEnumerable<int> ids, int? gradeLevel = null);
        Task<ReadingText?> GetByIdAsync(int id, int? mentorId = null);
        Task<ReadingText> AddAsync(ReadingText readingText);
        Task UpdateAsync(ReadingText readingText);
        Task DeleteAsync(ReadingText readingText);
    }
}