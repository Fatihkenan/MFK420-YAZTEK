using System.Text.RegularExpressions;
using YAZTEK.API.DTOs;
using YAZTEK.API.Entities;
using YAZTEK.API.Repositories;

namespace YAZTEK.API.Services
{
    public class MentorService : IMentorService
    {
        private readonly IMentorRepository _repository;

        public MentorService(IMentorRepository repository)
        {
            _repository = repository;
        }

        public async Task<List<MentorDto>> GetAllAsync()
        {
            var mentors = await _repository.GetAllAsync();
            return mentors.Select(MapToDto).ToList();
        }

        public async Task<MentorDto?> GetByIdAsync(int id)
        {
            var mentor = await _repository.GetByIdAsync(id);
            return mentor is null ? null : MapToDto(mentor);
        }

        public async Task<MentorDto> LoginOrCreateAsync(MentorLoginDto dto)
        {
            var normalizedName = Regex.Replace(dto.FullName.Trim(), @"\s+", " ");
            var existing = await _repository.GetByFullNameAsync(normalizedName);

            if (existing is not null)
                return MapToDto(existing);

            var created = await _repository.AddAsync(new Mentor
            {
                FullName = normalizedName,
                CreatedAt = DateTime.UtcNow
            });

            return MapToDto(created);
        }

        private static MentorDto MapToDto(Mentor entity) => new()
        {
            Id = entity.Id,
            FullName = entity.FullName,
            CreatedAt = entity.CreatedAt
        };
    }
}