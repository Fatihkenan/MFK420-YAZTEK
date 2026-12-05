using Microsoft.AspNetCore.Mvc;
using YAZTEK.API.Services;

namespace YAZTEK.API.Controllers
{
    [ApiController]
    [Route("api/reading-analysis")]
    public class ReadingAnalysisController : ControllerBase
    {
        private readonly IReadingAnalysisService _service;

        public ReadingAnalysisController(IReadingAnalysisService service)
        {
            _service = service;
        }

        [HttpPost]
        [RequestSizeLimit(26_214_400)]
        public async Task<IActionResult> Analyze(
            [FromForm] IFormFile? audio,
            [FromForm] string referenceText,
            [FromForm] string? textId,
            [FromForm] string? studentId,
            [FromForm] bool consent,
            CancellationToken cancellationToken)
        {
            if (audio is null || audio.Length == 0)
                return BadRequest(new { detail = "Ses dosyası boş." });

            if (string.IsNullOrWhiteSpace(referenceText))
                return BadRequest(new { detail = "Referans metin boş olamaz." });

            var result = await _service.AnalyzeAndSaveAsync(
                audio,
                referenceText,
                textId,
                studentId,
                consent,
                cancellationToken);

            return new ContentResult
            {
                StatusCode = result.StatusCode,
                Content = result.JsonBody,
                ContentType = "application/json; charset=utf-8"
            };
        }

        [HttpGet]
        public async Task<IActionResult> GetRecent([FromQuery] string? studentKey = null)
        {
            var items = await _service.GetRecentAsync(studentKey);
            return Ok(items);
        }
    }
}