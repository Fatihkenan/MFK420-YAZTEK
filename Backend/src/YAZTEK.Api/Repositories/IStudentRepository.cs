using YAZTEK.API.Entities;

namespace YAZTEK.API.Repositories;

public interface IStudentRepository
{
    Task<List<Student>> GetAllAsync(int mentorId, int[]? studentIds = null);
    Task<Student?> GetByIdAsync(int id, int? mentorId = null);
    Task AddAsync(Student student);
    void Remove(Student student);
    Task SaveChangesAsync();
}
