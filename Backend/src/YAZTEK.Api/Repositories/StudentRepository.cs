using Microsoft.EntityFrameworkCore;
using YAZTEK.API.Entities;
using YAZTEK.API.Persistence;

namespace YAZTEK.API.Repositories;

public class StudentRepository : IStudentRepository
{
    private readonly YaztekDbContext _context;

    public StudentRepository(YaztekDbContext context)
    {
        _context = context;
    }

    public async Task<List<Student>> GetAllAsync(int mentorId, int[]? studentIds = null)
    {
        var query = _context.Students.Where(student => student.MentorId == mentorId);
        if (studentIds is not null)
            query = query.Where(student => studentIds.Contains(student.Id));
        return await query.ToListAsync();
    }

    public async Task<Student?> GetByIdAsync(int id, int? mentorId = null)
    {
        return await _context.Students.SingleOrDefaultAsync(
            student => student.Id == id && (mentorId == null || student.MentorId == mentorId));
    }

    public async Task AddAsync(Student student)
    {
        await _context.Students.AddAsync(student);
    }

    // YENİ EKLENEN METOD
    public void Remove(Student student)
    {
        _context.Students.Remove(student);
    }

    public async Task SaveChangesAsync()
    {
        await _context.SaveChangesAsync();
    }
}
