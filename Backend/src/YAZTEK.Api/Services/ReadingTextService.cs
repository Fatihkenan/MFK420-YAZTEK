using System.Text.RegularExpressions;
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

        public async Task<List<ReadingTextDto>> GetAllAsync(int? gradeLevel = null, int? mentorId = null)
        {
            var texts = await _repository.GetAllAsync(gradeLevel, mentorId);
            return texts.Select(MapToDto).ToList();
        }

        public async Task<List<ReadingTextDto>> GetByIdsAsync(IEnumerable<int> ids, int? gradeLevel = null)
        {
            var texts = await _repository.GetByIdsAsync(ids, gradeLevel);
            return texts.Select(MapToDto).ToList();
        }

        public async Task<ReadingTextDto?> GetByIdAsync(int id, int? mentorId = null)
        {
            var text = await _repository.GetByIdAsync(id, mentorId);
            return text is null ? null : MapToDto(text);
        }

        public async Task<ReadingTextDto> CreateAsync(CreateReadingTextDto dto, int? mentorId = null)
        {
            var gradeLevel = dto.GradeLevel > 0 ? dto.GradeLevel : ExtractGradeLevel(dto.Grade);
            var grade = string.IsNullOrWhiteSpace(dto.Grade) ? $"{gradeLevel}. sınıf" : dto.Grade.Trim();

            var entity = new ReadingText
            {
                MentorId = mentorId,
                Title = dto.Title.Trim(),
                Content = dto.Content.Trim(),
                Level = string.IsNullOrWhiteSpace(dto.Level) ? "Orta" : dto.Level.Trim(),
                Grade = grade,
                GradeLevel = gradeLevel,
                FocusWords = SerializeFocusWords(dto.FocusWords),
                MentorNote = string.IsNullOrWhiteSpace(dto.MentorNote)
                    ? "Acele etme, nokta gördüğünde bir nefes al."
                    : dto.MentorNote.Trim(),
                WordCount = CountWords(dto.Content),
                CreatedAt = DateTime.UtcNow
            };

            var created = await _repository.AddAsync(entity);
            return MapToDto(created);
        }

        public async Task<bool> UpdateAsync(int id, CreateReadingTextDto dto, int? mentorId = null)
        {
            var existing = await _repository.GetByIdAsync(id, mentorId);
            if (existing is null) return false;

            var gradeLevel = dto.GradeLevel > 0 ? dto.GradeLevel : ExtractGradeLevel(dto.Grade);

            existing.Title = dto.Title.Trim();
            existing.Content = dto.Content.Trim();
            existing.Level = string.IsNullOrWhiteSpace(dto.Level) ? existing.Level : dto.Level.Trim();
            existing.Grade = string.IsNullOrWhiteSpace(dto.Grade) ? $"{gradeLevel}. sınıf" : dto.Grade.Trim();
            existing.GradeLevel = gradeLevel;
            existing.FocusWords = SerializeFocusWords(dto.FocusWords);
            existing.MentorNote = string.IsNullOrWhiteSpace(dto.MentorNote)
                ? existing.MentorNote
                : dto.MentorNote.Trim();
            existing.WordCount = CountWords(dto.Content);

            await _repository.UpdateAsync(existing);
            return true;
        }

        public async Task<bool> DeleteAsync(int id, int? mentorId = null)
        {
            var existing = await _repository.GetByIdAsync(id, mentorId);
            if (existing is null) return false;

            await _repository.DeleteAsync(existing);
            return true;
        }

        private static int CountWords(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return 0;
            return text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Length;
        }

        private static int ExtractGradeLevel(string? grade)
        {
            if (string.IsNullOrWhiteSpace(grade)) return 3;
            var match = Regex.Match(grade, @"\d+");
            return match.Success && int.TryParse(match.Value, out var parsed) ? Math.Clamp(parsed, 1, 12) : 3;
        }

        private static string SerializeFocusWords(List<string>? words)
        {
            if (words is null || words.Count == 0) return string.Empty;
            return string.Join(",", words.Select(w => w.Trim()).Where(w => !string.IsNullOrWhiteSpace(w)));
        }

        private static List<string> ParseFocusWords(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return new List<string>();
            return raw.Split(',', StringSplitOptions.RemoveEmptyEntries)
                      .Select(w => w.Trim())
                      .Where(w => !string.IsNullOrWhiteSpace(w))
                      .ToList();
        }

        private static ReadingTextDto MapToDto(ReadingText entity) => new()
        {
            Id = entity.Id,
            Title = entity.Title,
            Content = entity.Content,
            Level = entity.Level,
            Grade = entity.Grade,
            GradeLevel = entity.GradeLevel,
            FocusWords = ParseFocusWords(entity.FocusWords),
            MentorNote = entity.MentorNote,
            WordCount = entity.WordCount,
            CreatedAt = entity.CreatedAt
        };
    }
}