using YAZTEK.API.DTOs;
using YAZTEK.API.Entities;
using YAZTEK.API.Repositories;

namespace YAZTEK.API.Services
{
    public class ReadingTextService : IReadingTextService
    {
        private readonly IReadingTextRepository _repository;

        public ReadingTextService(IReadingTextRepository repository)
        {
            _repository = repository;
        }

        public async Task<List<ReadingTextDto>> GetAllAsync(int? gradeLevel = null)
        {
            var texts = await _repository.GetAllAsync(gradeLevel);
            return texts.Select(MapToDto).ToList();
        }

        public async Task<ReadingTextDto?> GetByIdAsync(int id)
        {
            var text = await _repository.GetByIdAsync(id);
            return text is null ? null : MapToDto(text);
        }

        public async Task<ReadingTextDto> CreateAsync(CreateReadingTextDto dto)
        {
            var entity = new ReadingText
            {
                Title = dto.Title.Trim(),
                Content = dto.Content.Trim(),
                GradeLevel = dto.GradeLevel,
                WordCount = CountWords(dto.Content),
                CreatedAt = DateTime.UtcNow
            };

            var created = await _repository.AddAsync(entity);
            return MapToDto(created);
        }

        public async Task<bool> UpdateAsync(int id, CreateReadingTextDto dto)
        {
            var existing = await _repository.GetByIdAsync(id);
            if (existing is null) return false;

            existing.Title = dto.Title.Trim();
            existing.Content = dto.Content.Trim();
            existing.GradeLevel = dto.GradeLevel;
            existing.WordCount = CountWords(dto.Content);

            await _repository.UpdateAsync(existing);
            return true;
        }

        public async Task<bool> DeleteAsync(int id)
        {
            var existing = await _repository.GetByIdAsync(id);
            if (existing is null) return false;

            await _repository.DeleteAsync(existing);
            return true;
        }

        private static int CountWords(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return 0;
            return text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Length;
        }

        private static ReadingTextDto MapToDto(ReadingText entity) => new()
        {
            Id = entity.Id,
            Title = entity.Title,
            Content = entity.Content,
            GradeLevel = entity.GradeLevel,
            WordCount = entity.WordCount,
            CreatedAt = entity.CreatedAt
        };
    }
}