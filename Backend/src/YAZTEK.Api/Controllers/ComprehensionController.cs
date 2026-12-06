using Microsoft.AspNetCore.Mvc;
using YAZTEK.API.DTOs;
using YAZTEK.API.Services;

namespace YAZTEK.API.Controllers;

[ApiController]
[Route("api/comprehension/attempts")]
public class ComprehensionController : ControllerBase
{
    private readonly IComprehensionService _service;

    public ComprehensionController(IComprehensionService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<ActionResult<List<ComprehensionAttemptSummaryDto>>> GetRecent(
        [FromQuery] string? studentKey,
        CancellationToken cancellationToken)
    {
        var items = await _service.GetRecentAttemptsAsync(studentKey, cancellationToken);
        return Ok(items);
    }

    [HttpPost]
    public async Task<ActionResult<ComprehensionAttemptResponseDto>> Create(
        [FromBody] CreateComprehensionAttemptDto dto,
        CancellationToken cancellationToken)
    {
        var result = await _service.CreateAttemptAsync(dto, cancellationToken);
        if (result.Status != "Ready")
            return BadRequest(result);

        return Ok(result);
    }

    [HttpPost("{attemptId:int}/submit")]
    public async Task<ActionResult<ComprehensionSubmitResponseDto>> Submit(
        int attemptId,
        [FromBody] SubmitComprehensionAttemptDto dto,
        CancellationToken cancellationToken)
    {
        var result = await _service.SubmitAttemptAsync(attemptId, dto, cancellationToken);
        if (result is null)
            return NotFound(new { message = "Anlama testi denemesi bulunamadı." });

        return Ok(result);
    }
}