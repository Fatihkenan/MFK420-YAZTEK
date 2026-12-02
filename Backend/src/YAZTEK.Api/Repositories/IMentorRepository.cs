using YAZTEK.API.Entities;

namespace YAZTEK.API.Repositories
{
    public interface IMentorRepository
    {
        Task<List<Mentor>> GetAllAsync();
        Task<Mentor?> GetByIdAsync(int id);
        Task<Mentor?> GetByFullNameAsync(string fullName);
        Task<Mentor> AddAsync(Mentor mentor);
    }
}