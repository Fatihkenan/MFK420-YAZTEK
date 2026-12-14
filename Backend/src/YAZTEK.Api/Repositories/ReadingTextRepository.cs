using Microsoft.EntityFrameworkCore;
using YAZTEK.API.Entities;
using YAZTEK.API.Persistence;

namespace YAZTEK.API.Repositories
{
    public class ReadingTextRepository : IReadingTextRepository
    {
        private readonly YaztekDbContext _context;

        public ReadingTextRepository(YaztekDbContext context)
        {
            _context = context;
        }

        public async Task<List<ReadingText>> GetAllAsync(int? gradeLevel = null, int? mentorId = null)
        {
            var query = _context.ReadingTexts.AsNoTracking().AsQueryable();

            if (mentorId.HasValue)
            {
                query = query.Where(x => x.MentorId == mentorId.Value);
            }

            if (gradeLevel.HasValue)
            {
                query = query.Where(x => x.GradeLevel == gradeLevel.Value);
            }

            return await query.OrderByDescending(x => x.CreatedAt).ToListAsync();
        }

        public async Task<List<ReadingText>> GetByIdsAsync(IEnumerable<int> ids, int? gradeLevel = null)
        {
            var idList = ids.Where(id => id > 0).Distinct().ToList();
            if (idList.Count == 0) return new List<ReadingText>();

            var query = _context.ReadingTexts
                .AsNoTracking()
                .Where(x => idList.Contains(x.Id));

            if (gradeLevel.HasValue)
            {
                query = query.Where(x => x.GradeLevel == gradeLevel.Value);
            }

            return await query.OrderByDescending(x => x.CreatedAt).ToListAsync();
        }

        public async Task<ReadingText?> GetByIdAsync(int id, int? mentorId = null)
        {
            if (mentorId.HasValue)
            {
                return await _context.ReadingTexts
                    .FirstOrDefaultAsync(x => x.Id == id && x.MentorId == mentorId.Value);
            }

            return await _context.ReadingTexts.FindAsync(id);
        }

        public async Task<ReadingText> AddAsync(ReadingText readingText)
        {
            _context.ReadingTexts.Add(readingText);
            await _context.SaveChangesAsync();
            return readingText;
        }

        public async Task UpdateAsync(ReadingText readingText)
        {
            _context.ReadingTexts.Update(readingText);
            await _context.SaveChangesAsync();
        }

        public async Task DeleteAsync(ReadingText readingText)
        {
            _context.ReadingTexts.Remove(readingText);
            await _context.SaveChangesAsync();
        }
    }
}