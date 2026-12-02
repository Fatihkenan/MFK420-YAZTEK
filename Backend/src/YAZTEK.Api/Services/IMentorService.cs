using YAZTEK.API.DTOs;

namespace YAZTEK.API.Services
{
    public interface IMentorService
    {
        Task<List<MentorDto>> GetAllAsync();
        Task<MentorDto?> GetByIdAsync(int id);
        Task<MentorDto> LoginOrCreateAsync(MentorLoginDto dto);
    }
}