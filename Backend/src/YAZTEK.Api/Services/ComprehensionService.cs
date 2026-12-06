using Microsoft.EntityFrameworkCore;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using YAZTEK.API.DTOs;
using YAZTEK.API.Entities;
using YAZTEK.API.Persistence;

namespace YAZTEK.API.Services;

public class ComprehensionService : IComprehensionService
{
    private static readonly CultureInfo TrCulture = CultureInfo.GetCultureInfo("tr-TR");
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    private static readonly HashSet<string> StopWords = new(StringComparer.Ordinal)
    {
        "ve", "ile", "bir", "bu", "şu", "o", "için", "de", "da", "her", "en", "çok", "daha",
        "ama", "fakat", "ancak", "gibi", "kadar", "sonra", "önce", "diye", "mi", "mı", "mu", "mü",
        "ise", "ki", "ya", "hem", "ne", "nasıl", "neden", "niçin", "zaman", "gün", "şey", "olan",
        "olarak", "üzere", "kendi", "onlar", "bunu", "şunu", "böyle", "öyle", "artık", "bile"
    };

    private static readonly string[] DistractorTopics =
    {
        "Uzay istasyonunda yeni bir gezegen keşfeden astronotların yolculuğu anlatılmaktadır.",
        "Deniz altındaki eski bir gemiyi araştıran dalgıçların macerası anlatılmaktadır.",
        "Kış uykusuna yatan kutup ayılarının buzullardaki yaşamı anlatılmaktadır.",
        "Büyük bir şehirde tren istasyonu kuran mühendislerin çalışması anlatılmaktadır.",
        "Eski bir kütüphanede gizli harita bulan öğrencilerin araştırması anlatılmaktadır.",
        "Çölde yolunu arayan bir kervanın su bulma öyküsü anlatılmaktadır.",
        "Dağ zirvesine tırmanan dağcıların kamp hazırlıkları anlatılmaktadır.",
        "Laboratuvarda robot tasarlayan bilim insanlarının deneyi anlatılmaktadır."
    };

    private static readonly string[] DistractorStatements =
    {
        "Akşam olunca herkes büyük salonda müzik dinledi.",
        "Sabah erkenden başlayan kar fırtınası bütün yolları kapattı.",
        "Öğleden sonra kırmızı yelkenli gemi limandan uzaklaştı.",
        "Çocuklar müzede eski zamanlardan kalma paraları inceledi.",
        "Tren istasyonunda yolcular uzun süre bilet sırası bekledi.",
        "Balon gökyüzüne yükseldikçe şehir küçücük görünmeye başladı.",
        "Kaptan dürbünle uzak adadaki deniz fenerini izledi.",
        "Bilim insanları yeni bir teleskopla yıldızları gözlemledi.",
        "Fırıncı sabah erkenden sıcak ekmekleri tezgâha dizdi.",
        "Uçak bulutların üzerinden geçerek yeni bir şehre indi."
    };

    private static readonly string[] DistractorWords =
    {
        "kütüphane", "pencere", "otobüs", "defter", "köprü", "bisiklet", "fırtına",
        "yıldız", "liman", "harita", "televizyon", "şemsiye", "merdiven", "pusula",
        "çanta", "vapur", "bahçıvan", "kamyon", "müze", "kalem", "roket", "çadır",
        "saat", "teleskop"
    };

    private readonly YaztekDbContext _context;

    public ComprehensionService(YaztekDbContext context)
    {
        _context = context;
    }

    public async Task<ComprehensionAttemptResponseDto> CreateAttemptAsync(
        CreateComprehensionAttemptDto dto,
        CancellationToken cancellationToken = default)
    {
        var idempotencyKey = string.IsNullOrWhiteSpace(dto.IdempotencyKey)
            ? Guid.NewGuid().ToString()
            : dto.IdempotencyKey.Trim();

        var existing = await _context.ComprehensionAttempts
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.IdempotencyKey == idempotencyKey, cancellationToken);

        if (existing is not null)
        {
            var existingQuestions = JsonSerializer.Deserialize<List<StoredQuestion>>(existing.QuestionsJson, JsonOptions) ?? new();
            return new ComprehensionAttemptResponseDto
            {
                Id = existing.Id,
                Status = "Ready",
                Questions = existingQuestions.Select(ToPublicDto).ToList()
            };
        }

        var sourceText = (dto.SourceText ?? string.Empty).Trim();
        var title = string.IsNullOrWhiteSpace(dto.TextTitle) ? "Okuma Metni" : dto.TextTitle.Trim();

        if (string.IsNullOrWhiteSpace(sourceText))
        {
            return new ComprehensionAttemptResponseDto
            {
                Status = "Failed",
                Error = "Soru üretmek için metin içeriği boş olamaz."
            };
        }

        var seed = ComputeSeed(idempotencyKey + title + sourceText);
        var storedQuestions = BuildQuestions(title, sourceText, seed);

        var entity = new ComprehensionAttempt
        {
            IdempotencyKey = idempotencyKey,
            StudentId = int.TryParse(dto.StudentId, out var parsedStudentId) ? parsedStudentId : null,
            StudentKey = dto.StudentId?.Trim() ?? string.Empty,
            ReadingTextId = int.TryParse(dto.TextId, out var parsedTextId) ? parsedTextId : null,
            TextKey = dto.TextId?.Trim() ?? string.Empty,
            TextTitle = title,
            SourceText = sourceText,
            Status = "Ready",
            MaxScore = storedQuestions.Count,
            QuestionsJson = JsonSerializer.Serialize(storedQuestions, JsonOptions),
            CreatedAt = DateTime.UtcNow
        };

        _context.ComprehensionAttempts.Add(entity);
        await _context.SaveChangesAsync(cancellationToken);

        return new ComprehensionAttemptResponseDto
        {
            Id = entity.Id,
            Status = "Ready",
            Questions = storedQuestions.Select(ToPublicDto).ToList()
        };
    }

    public async Task<ComprehensionSubmitResponseDto?> SubmitAttemptAsync(
        int attemptId,
        SubmitComprehensionAttemptDto dto,
        CancellationToken cancellationToken = default)
    {
        var entity = await _context.ComprehensionAttempts
            .FirstOrDefaultAsync(x => x.Id == attemptId, cancellationToken);

        if (entity is null) return null;

        var questions = JsonSerializer.Deserialize<List<StoredQuestion>>(entity.QuestionsJson, JsonOptions) ?? new();
        var answerMap = (dto.Answers ?? new List<ComprehensionAnswerInputDto>())
            .Where(a => !string.IsNullOrWhiteSpace(a.QuestionId))
            .GroupBy(a => a.QuestionId)
            .ToDictionary(g => g.Key, g => g.First());

        var feedbacks = new List<ComprehensionAnswerFeedbackDto>();
        var skills = new List<ComprehensionSkillScoreDto>();
        double totalScore = 0;

        foreach (var q in questions.OrderBy(x => x.Order))
        {
            answerMap.TryGetValue(q.Id, out var userAnswer);
            var feedback = EvaluateMultipleChoice(q, userAnswer);

            totalScore += feedback.Score;
            feedbacks.Add(feedback);
            skills.Add(new ComprehensionSkillScoreDto
            {
                Skill = q.Skill,
                Score = feedback.Score,
                Maximum = 1
            });
        }

        var response = new ComprehensionSubmitResponseDto
        {
            AttemptId = entity.Id,
            TotalScore = totalScore,
            MaxScore = questions.Count,
            IsFinal = true,
            ReviewRequiredCount = 0,
            Answers = feedbacks,
            Skills = skills
        };

        entity.Status = "Submitted";
        entity.TotalScore = totalScore;
        entity.IsFinal = true;
        entity.ReviewRequiredCount = 0;
        entity.ResultJson = JsonSerializer.Serialize(response, JsonOptions);
        entity.SubmittedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync(cancellationToken);
        return response;
    }

    public async Task<List<ComprehensionAttemptSummaryDto>> GetRecentAttemptsAsync(
        string? studentKey = null,
        CancellationToken cancellationToken = default)
    {
        var query = _context.ComprehensionAttempts
            .AsNoTracking()
            .Where(x => x.Status == "Submitted");

        if (!string.IsNullOrWhiteSpace(studentKey))
        {
            var trimmed = studentKey.Trim();
            query = query.Where(x => x.StudentKey == trimmed || (x.StudentId != null && x.StudentId.ToString() == trimmed));
        }

        var entities = await query
            .OrderByDescending(x => x.SubmittedAt ?? x.CreatedAt)
            .Take(20)
            .ToListAsync(cancellationToken);

        return entities.Select(x =>
        {
            var skills = new List<ComprehensionSkillScoreDto>();
            if (!string.IsNullOrWhiteSpace(x.ResultJson))
            {
                try
                {
                    var parsed = JsonSerializer.Deserialize<ComprehensionSubmitResponseDto>(x.ResultJson, JsonOptions);
                    if (parsed?.Skills is not null)
                        skills = parsed.Skills;
                }
                catch
                {
                    // Eski veya eksik kayıtlarda boş beceri listesi dön
                }
            }

            return new ComprehensionAttemptSummaryDto
            {
                Id = x.Id,
                StudentId = x.StudentId,
                StudentKey = x.StudentKey,
                ReadingTextId = x.ReadingTextId,
                TextKey = x.TextKey,
                TextTitle = x.TextTitle,
                Status = x.Status,
                TotalScore = x.TotalScore,
                MaxScore = x.MaxScore,
                CreatedAt = x.CreatedAt,
                SubmittedAt = x.SubmittedAt,
                Skills = skills
            };
        }).ToList();
    }

    private static List<StoredQuestion> BuildQuestions(string title, string sourceText, int seed)
    {
        var rng = new Random(seed);
        var sentences = SplitSentences(sourceText);
        var normalizedFull = Normalize(sourceText);
        var contentWords = ExtractContentWords(sourceText);
        var displayWords = ExtractDisplayContentWords(sourceText);
        var firstSentence = sentences[0];
        var lastSentence = sentences[^1];
        var usedClozeWords = new HashSet<string>(StringComparer.Ordinal);
        var statementPool = DistractorStatements
            .Where(s => !HasSignificantOverlap(s, contentWords))
            .OrderBy(_ => rng.Next())
            .ToList();

        var questions = new List<StoredQuestion>();

        // 1. Ana fikir (Çoktan seçmeli)
        var summaryClip = TrimClip(firstSentence, 95);
        var correctMain = $"“{title}” metninde “{summaryClip}” olayı anlatılmaktadır.";
        var mainDistractors = DistractorTopics
            .Where(t => !HasSignificantOverlap(t, contentWords))
            .OrderBy(_ => rng.Next())
            .Take(3)
            .ToList();
        questions.Add(CreateMultipleChoice(
            id: "q1",
            order: 1,
            skill: "main_idea",
            prompt: $"“{title}” başlıklı metnin ana konusu aşağıdakilerden hangisidir?",
            correctOption: correctMain,
            distractors: mainDistractors,
            evidence: firstSentence,
            explanation: "Metnin başlığı ve temel cümlesi bu seçeneği doğrudan desteklemektedir.",
            rng: rng));

        // 2. Önemli bilgi — boşluk doldurma 1 (Çoktan seçmeli)
        var cloze1 = PickClozeTarget(sentences, usedClozeWords, rng);
        usedClozeWords.Add(Normalize(cloze1.TargetWord));
        questions.Add(CreateMultipleChoice(
            id: "q2",
            order: 2,
            skill: "key_detail",
            prompt: $"Metne göre aşağıdaki cümlede boş bırakılan yere hangi kelime gelmelidir?\n“{cloze1.MaskedSentence}”",
            correctOption: cloze1.TargetWord,
            distractors: PickWordDistractors(normalizedFull, cloze1.TargetWord, rng),
            evidence: cloze1.OriginalSentence,
            explanation: $"Metinde bu boşlukta “{cloze1.TargetWord}” kelimesi geçmektedir.",
            rng: rng));

        // 3. Bağlamdan anlam / Metinde doğrudan geçen bilgi (Çoktan seçmeli)
        var detailSentence = sentences.Count > 1 ? sentences[rng.Next(sentences.Count)] : firstSentence;
        var detailPhrase = ExtractPhrase(detailSentence, rng, preferEnd: false);
        questions.Add(CreateMultipleChoice(
            id: "q3",
            order: 3,
            skill: "context_meaning",
            prompt: "Metindeki ifadeler dikkate alındığında aşağıdakilerden hangisi metinde doğrudan yer alan bir bilgidir?",
            correctOption: detailPhrase,
            distractors: statementPool.Take(3).ToList(),
            evidence: detailSentence,
            explanation: "Bu ifade metnin kendi cümlelerinde doğrudan yer almaktadır.",
            rng: rng));

        // 4. Karakter / olay ilişkisi — boşluk doldurma 2 (Çoktan seçmeli)
        var cloze2 = PickClozeTarget(sentences, usedClozeWords, rng);
        usedClozeWords.Add(Normalize(cloze2.TargetWord));
        questions.Add(CreateMultipleChoice(
            id: "q4",
            order: 4,
            skill: "character_event_relationship",
            prompt: $"Metindeki olay ve varlık ilişkisine göre aşağıdaki cümleyi hangi kelime doğru tamamlar?\n“{cloze2.MaskedSentence}”",
            correctOption: cloze2.TargetWord,
            distractors: PickWordDistractors(normalizedFull, cloze2.TargetWord, rng),
            evidence: cloze2.OriginalSentence,
            explanation: $"Metindeki olay akışına göre doğru kelime “{cloze2.TargetWord}” olmalıdır.",
            rng: rng));

        // 5. Neden-sonuç / Olay akışı — boşluk doldurma 3 (Çoktan seçmeli)
        var causeSentences = sentences.Where(s =>
            Normalize(s).Contains("için") || Normalize(s).Contains("çünkü")
            || Normalize(s).Contains("ınca") || Normalize(s).Contains("ince")
            || Normalize(s).Contains("ken")).ToList();
        var cloze3 = PickClozeTarget(causeSentences.Count > 0 ? causeSentences : sentences, usedClozeWords, rng);
        usedClozeWords.Add(Normalize(cloze3.TargetWord));
        questions.Add(CreateMultipleChoice(
            id: "q5",
            order: 5,
            skill: "cause_effect",
            prompt: $"Metindeki olay akışına göre cümledeki boşluğu hangi kelime doğru tamamlar?\n“{cloze3.MaskedSentence}”",
            correctOption: cloze3.TargetWord,
            distractors: PickWordDistractors(normalizedFull, cloze3.TargetWord, rng),
            evidence: cloze3.OriginalSentence,
            explanation: $"Olayın akışına göre cümlede “{cloze3.TargetWord}” kelimesi yer almaktadır.",
            rng: rng));

        // 6. Çıkarım / Dikkatli okuma — metinde geçmeyen kelime (Çoktan seçmeli)
        if (displayWords.Count >= 3)
        {
            var realWords = displayWords.OrderBy(_ => rng.Next()).Take(3).ToList();
            var foreignWord = PickWordDistractors(normalizedFull, string.Empty, rng).First();
            questions.Add(CreateMultipleChoice(
                id: "q6",
                order: 6,
                skill: "inference",
                prompt: "Okuduğun metne göre aşağıdaki kelimelerden hangisi metinde GEÇMEMEKTEDİR?",
                correctOption: foreignWord,
                distractors: realWords,
                evidence: firstSentence,
                explanation: $"“{foreignWord}” kelimesi bu metinde yer almamaktadır; diğer kelimeler metinde geçmektedir.",
                rng: rng));
        }
        else
        {
            var presentWord = displayWords.FirstOrDefault() ?? title;
            questions.Add(CreateMultipleChoice(
                id: "q6",
                order: 6,
                skill: "inference",
                prompt: "Okuduğun metne göre aşağıdaki kelimelerden hangisi metinde GEÇMEKTEDİR?",
                correctOption: presentWord,
                distractors: PickWordDistractors(normalizedFull, presentWord, rng),
                evidence: firstSentence,
                explanation: $"“{presentWord}” kelimesi metinde doğrudan yer almaktadır.",
                rng: rng));
        }

        // 7. Genel değerlendirme (Çoktan seçmeli)
        var closingPhrase = sentences.Count > 1
            ? TrimClip(lastSentence, 95)
            : ExtractPhrase(lastSentence, rng, preferEnd: true);
        var evalCorrect = $"Metinde “{closingPhrase}” bilgisine ulaşılabilir.";
        var evalDistractors = statementPool.Skip(3).Take(3).ToList();
        if (evalDistractors.Count < 3)
            evalDistractors = statementPool.Take(3).ToList();

        questions.Add(CreateMultipleChoice(
            id: "q7",
            order: 7,
            skill: "general_evaluation",
            prompt: $"“{title}” metnini dikkatlice okuyan bir öğrenci aşağıdakilerden hangisini söyleyebilir?",
            correctOption: evalCorrect,
            distractors: evalDistractors,
            evidence: lastSentence,
            explanation: "Bu yargı metnin kendi ifadeleriyle birebir örtüşmektedir.",
            rng: rng));

        return questions;
    }

    private static StoredQuestion CreateMultipleChoice(
        string id,
        int order,
        string skill,
        string prompt,
        string correctOption,
        List<string> distractors,
        string evidence,
        string explanation,
        Random rng)
    {
        var allOptions = new List<(string Text, bool IsCorrect)> { (correctOption, true) };
        foreach (var d in distractors.Where(x => !string.Equals(x, correctOption, StringComparison.OrdinalIgnoreCase)).Take(3))
            allOptions.Add((d, false));

        var shuffled = allOptions.OrderBy(_ => rng.Next()).ToList();
        var correctIndex = shuffled.FindIndex(x => x.IsCorrect);

        return new StoredQuestion
        {
            Id = id,
            Order = order,
            Skill = skill,
            Type = "multiple_choice",
            Prompt = prompt,
            Options = shuffled.Select(x => x.Text).ToList(),
            CorrectOptionIndex = correctIndex,
            Evidence = evidence,
            Explanation = explanation
        };
    }

    private static ComprehensionAnswerFeedbackDto EvaluateMultipleChoice(
        StoredQuestion q,
        ComprehensionAnswerInputDto? answer)
    {
        var isCorrect = answer?.SelectedOptionIndex is not null && answer.SelectedOptionIndex == q.CorrectOptionIndex;
        return new ComprehensionAnswerFeedbackDto
        {
            QuestionId = q.Id,
            Status = isCorrect ? "Correct" : "Incorrect",
            Score = isCorrect ? 1 : 0,
            Feedback = isCorrect ? "Harika! Doğru seçeneği buldun." : "Bu soruda doğru seçenek farklıydı.",
            Explanation = q.Explanation,
            Evidence = q.Evidence,
            EvidenceVerified = !string.IsNullOrWhiteSpace(q.Evidence),
            CorrectOptionIndex = q.CorrectOptionIndex
        };
    }

    private static (string OriginalSentence, string MaskedSentence, string TargetWord) PickClozeTarget(
        List<string> sentences,
        HashSet<string> usedNormalizedWords,
        Random rng)
    {
        var candidates = new List<(string Sentence, string Word, int Index, int Length)>();

        foreach (var sentence in sentences)
        {
            var matches = Regex.Matches(sentence, @"[A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]+");
            foreach (Match m in matches)
            {
                var norm = Normalize(m.Value);
                if (norm.Length < 4 || StopWords.Contains(norm) || usedNormalizedWords.Contains(norm))
                    continue;
                candidates.Add((sentence, m.Value, m.Index, m.Length));
            }
        }

        if (candidates.Count == 0)
        {
            foreach (var sentence in sentences)
            {
                var matches = Regex.Matches(sentence, @"[A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]+");
                foreach (Match m in matches)
                {
                    var norm = Normalize(m.Value);
                    if (norm.Length >= 3 && !StopWords.Contains(norm))
                        candidates.Add((sentence, m.Value, m.Index, m.Length));
                }
            }
        }

        if (candidates.Count == 0)
        {
            var fallbackSentence = sentences[0];
            var m = Regex.Matches(fallbackSentence, @"[A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]+")
                .OrderByDescending(x => x.Length)
                .FirstOrDefault();
            if (m is null) return (fallbackSentence, "____", "metin");
            var masked = fallbackSentence[..m.Index] + "____" + fallbackSentence[(m.Index + m.Length)..];
            return (fallbackSentence, masked, m.Value);
        }

        var chosen = candidates[rng.Next(candidates.Count)];
        var maskedSentence = chosen.Sentence[..chosen.Index] + "____" + chosen.Sentence[(chosen.Index + chosen.Length)..];
        return (chosen.Sentence, maskedSentence, chosen.Word);
    }

    private static List<string> PickWordDistractors(string normalizedFullText, string targetWord, Random rng)
    {
        var targetNorm = Normalize(targetWord);
        return DistractorWords
            .Where(w => Normalize(w) != targetNorm && !normalizedFullText.Contains(Normalize(w)))
            .OrderBy(_ => rng.Next())
            .Take(3)
            .ToList();
    }

    private static string ExtractPhrase(string sentence, Random rng, bool preferEnd)
    {
        var clean = sentence.Trim();
        var words = clean.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (words.Length <= 7) return clean;
        var count = Math.Min(6, words.Length);
        var start = preferEnd
            ? Math.Max(0, words.Length - count)
            : rng.Next(Math.Max(1, words.Length - count));
        var slice = string.Join(" ", words.Skip(start).Take(count)).TrimEnd(',', ';');
        return (start > 0 ? "…" : string.Empty) + slice + (start + count < words.Length ? "…" : string.Empty);
    }

    private static List<string> SplitSentences(string text)
    {
        var matches = Regex.Matches(text, @"[^.!?]+[.!?]?");
        var list = matches.Select(m => m.Value.Trim()).Where(s => !string.IsNullOrWhiteSpace(s)).ToList();
        return list.Count > 0 ? list : new List<string> { text.Trim() };
    }

    private static List<string> ExtractContentWords(string text)
    {
        return Regex.Matches(text, @"[A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]+")
            .Select(m => Normalize(m.Value))
            .Where(w => w.Length >= 3 && !StopWords.Contains(w))
            .Distinct()
            .ToList();
    }

    private static List<string> ExtractDisplayContentWords(string text)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var list = new List<string>();
        foreach (Match m in Regex.Matches(text, @"[A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]+"))
        {
            var norm = Normalize(m.Value);
            if (norm.Length < 4 || StopWords.Contains(norm) || !seen.Add(norm))
                continue;
            list.Add(m.Value.ToLower(TrCulture));
        }
        return list;
    }

    private static bool HasSignificantOverlap(string candidate, List<string> sourceWords)
    {
        var candidateWords = ExtractContentWords(candidate);
        var hits = 0;
        foreach (var cw in candidateWords)
        {
            if (sourceWords.Any(sw => sw == cw || (Math.Min(sw.Length, cw.Length) >= 4 && sw[..4] == cw[..4])))
                hits++;
        }
        return hits >= 2;
    }

    private static string Normalize(string input)
    {
        if (string.IsNullOrWhiteSpace(input)) return string.Empty;
        var lower = input.Replace('I', 'ı').Replace('İ', 'i').ToLower(TrCulture);
        return Regex.Replace(lower, @"[^a-zçğıöşüâîû0-9\s]", string.Empty).Trim();
    }

    private static string TrimClip(string text, int maxLen)
    {
        if (text.Length <= maxLen) return text;
        return text[..maxLen].TrimEnd() + "…";
    }

    private static int ComputeSeed(string input)
    {
        unchecked
        {
            int hash = 23;
            foreach (char c in input)
                hash = (hash * 31) + c;
            return hash;
        }
    }

    private static ComprehensionQuestionDto ToPublicDto(StoredQuestion q) => new()
    {
        Id = q.Id,
        Order = q.Order,
        Skill = q.Skill,
        Type = "multiple_choice",
        Prompt = q.Prompt,
        Options = q.Options
    };

    private class StoredQuestion
    {
        public string Id { get; set; } = string.Empty;
        public int Order { get; set; }
        public string Skill { get; set; } = string.Empty;
        public string Type { get; set; } = "multiple_choice";
        public string Prompt { get; set; } = string.Empty;
        public List<string>? Options { get; set; }
        public int? CorrectOptionIndex { get; set; }
        public string Evidence { get; set; } = string.Empty;
        public string Explanation { get; set; } = string.Empty;
    }
}