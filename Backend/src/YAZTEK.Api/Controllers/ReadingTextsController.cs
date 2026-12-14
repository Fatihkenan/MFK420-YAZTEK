using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Net.Http.Headers;
using System.Security.Claims;
using YAZTEK.API.DTOs;
using YAZTEK.API.Services;

namespace YAZTEK.API.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class ReadingTextsController : ControllerBase
    {
        private static readonly HttpClient OcrClient = new()
        {
            Timeout = TimeSpan.FromMinutes(3)
        };

        private readonly IReadingTextService _service;
        private readonly IStudentService _studentService;
        private readonly IConfiguration _configuration;
        private int UserId => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;

        public ReadingTextsController(
            IReadingTextService service,
            IStudentService studentService,
            IConfiguration configuration)
        {
            _service = service;
            _studentService = studentService;
            _configuration = configuration;
        }

        [HttpGet]
        public async Task<ActionResult<List<ReadingTextDto>>> GetAll([FromQuery] int? gradeLevel)
        {
            if (UserId <= 0) return Unauthorized();

            if (User.IsInRole("Mentor"))
            {
                var mentorTexts = await _service.GetAllAsync(gradeLevel, UserId);
                return Ok(mentorTexts);
            }

            if (User.IsInRole("Student"))
            {
                var student = await _studentService.GetStudentByIdAsync(UserId);
                if (student is null) return NotFound("Öğrenci bulunamadı.");
                if (student.AssignedTextIds.Count == 0) return Ok(new List<ReadingTextDto>());

                var assignedTexts = await _service.GetByIdsAsync(student.AssignedTextIds, gradeLevel);
                return Ok(assignedTexts);
            }

            return Forbid();
        }

        [HttpGet("{id:int}")]
        public async Task<ActionResult<ReadingTextDto>> GetById(int id)
        {
            if (UserId <= 0) return Unauthorized();

            if (User.IsInRole("Mentor"))
            {
                var text = await _service.GetByIdAsync(id, UserId);
                if (text is null) return NotFound();
                return Ok(text);
            }

            if (User.IsInRole("Student"))
            {
                var student = await _studentService.GetStudentByIdAsync(UserId);
                if (student is null || !student.AssignedTextIds.Contains(id))
                    return Forbid();

                var text = await _service.GetByIdAsync(id);
                if (text is null) return NotFound();
                return Ok(text);
            }

            return Forbid();
        }

        [Authorize(Roles = "Mentor")]
        [HttpPost]
        public async Task<ActionResult<ReadingTextDto>> Create([FromBody] CreateReadingTextDto dto)
        {
            if (UserId <= 0) return Unauthorized();

            var created = await _service.CreateAsync(dto, UserId);
            return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
        }

        [Authorize(Roles = "Mentor")]
        [HttpPost("extract-from-image")]
        [RequestSizeLimit(15 * 1024 * 1024)]
        public async Task<IActionResult> ExtractFromImage(IFormFile? image, CancellationToken cancellationToken)
        {
            if (image is null || image.Length == 0)
                return BadRequest(new { message = "Lütfen bir fotoğraf dosyası seçin." });

            if (!string.IsNullOrWhiteSpace(image.ContentType) &&
                !image.ContentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
            {
                return StatusCode(StatusCodes.Status415UnsupportedMediaType,
                    new { message = "Yalnızca fotoğraf dosyaları (JPG, PNG, WebP) desteklenir." });
            }

            var baseUrl = (_configuration["InferenceService:BaseUrl"]
                ?? _configuration["SpeechInference:BaseUrl"]
                ?? "http://127.0.0.1:8000").TrimEnd('/');
            var ocrEndpoint = $"{baseUrl}/ocr";

            try
            {
                using var form = new MultipartFormDataContent();
                await using var stream = image.OpenReadStream();
                using var fileContent = new StreamContent(stream);
                fileContent.Headers.ContentType = MediaTypeHeaderValue.Parse(
                    string.IsNullOrWhiteSpace(image.ContentType) ? "image/jpeg" : image.ContentType);

                form.Add(fileContent, "image", string.IsNullOrWhiteSpace(image.FileName) ? "photo.jpg" : image.FileName);

                using var response = await OcrClient.PostAsync(ocrEndpoint, form, cancellationToken);
                var body = await response.Content.ReadAsStringAsync(cancellationToken);

                return new ContentResult
                {
                    StatusCode = (int)response.StatusCode,
                    Content = string.IsNullOrWhiteSpace(body) ? "{}" : body,
                    ContentType = "application/json"
                };
            }
            catch (HttpRequestException)
            {
                return StatusCode(StatusCodes.Status503ServiceUnavailable,
                    new { message = "Python AI (OCR) servisine (port 8000) ulaşılamadı. Servisin çalıştığından emin olun." });
            }
            catch (TaskCanceledException)
            {
                return StatusCode(StatusCodes.Status504GatewayTimeout,
                    new { message = "Fotoğraf okuma işlemi zaman aşımına uğradı. Daha küçük bir fotoğraf deneyin." });
            }
        }

        [Authorize(Roles = "Mentor")]
        [HttpPut("{id:int}")]
        public async Task<IActionResult> Update(int id, [FromBody] CreateReadingTextDto dto)
        {
            if (UserId <= 0) return Unauthorized();

            var updated = await _service.UpdateAsync(id, dto, UserId);
            if (!updated) return NotFound();
            return NoContent();
        }

        [Authorize(Roles = "Mentor")]
        [HttpDelete("{id:int}")]
        public async Task<IActionResult> Delete(int id)
        {
            if (UserId <= 0) return Unauthorized();

            var deleted = await _service.DeleteAsync(id, UserId);
            if (!deleted) return NotFound();
            return NoContent();
        }
    }
}