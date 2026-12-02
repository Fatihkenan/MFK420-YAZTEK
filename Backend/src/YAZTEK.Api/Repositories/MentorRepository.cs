using Microsoft.EntityFrameworkCore;
using YAZTEK.API.Entities;
using YAZTEK.API.Persistence;

namespace YAZTEK.API.Repositories
{
    public class MentorRepository : IMentorRepository
    {
        private readonly YaztekDbContext _context;

        public MentorRepository(YaztekDbContext context)
        {
            _context = context;
        }

        public async Task<List<Mentor>> GetAllAsync()
        {
            return await _context.Mentors
                .AsNoTracking()
                .OrderByDescending(x => x.CreatedAt)
                .ToListAsync();
        }

        public async Task<Mentor?> GetByIdAsync(int id)
        {
            return await _context.Mentors.FindAsync(id);
        }

        public async Task<Mentor?> GetByFullNameAsync(string fullName)
        {
            var lowered = fullName.ToLower();
            return await _context.Mentors
                .FirstOrDefaultAsync(x => x.FullName.ToLower() == lowered);
        }

        public async Task<Mentor> AddAsync(Mentor mentor)
        {
            _context.Mentors.Add(mentor);
            await _context.SaveChangesAsync();
            return mentor;
        }
    }
}