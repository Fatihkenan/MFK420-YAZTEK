using Microsoft.AspNetCore.Mvc;
using YAZTEK.API.DTOs;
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
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(26_214_400)]
        public async Task<IActionResult> Analyze(
            [FromForm] ReadingAnalysisRequestDto request,
            CancellationToken cancellationToken)
        {
            if (request.Audio is null || request.Audio.Length == 0)
                return BadRequest(new { detail = "Ses dosyası boş." });

            if (string.IsNullOrWhiteSpace(request.ReferenceText))
                return BadRequest(new { detail = "Referans metin boş olamaz." });

            var result = await _service.AnalyzeAndSaveAsync(
                request.Audio,
                request.ReferenceText,
                request.TextId,
                request.StudentId,
                request.Consent,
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