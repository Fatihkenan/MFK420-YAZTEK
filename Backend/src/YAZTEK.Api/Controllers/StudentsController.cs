using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using YAZTEK.API.DTOs;
using YAZTEK.API.Services;

namespace YAZTEK.API.Controllers;

[Authorize]
[Route("api/[controller]")]
[ApiController]
public class StudentsController : ControllerBase
{
    private readonly IStudentService _studentService;
    private readonly IReadingTextService _readingTextService;
    private int UserId => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;

    public StudentsController(IStudentService studentService, IReadingTextService readingTextService)
    {
        _studentService = studentService;
        _readingTextService = readingTextService;
    }

    [Authorize(Roles = "Mentor")]
    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var students = await _studentService.GetAllStudentsAsync(UserId);
        return Ok(students);
    }

    [Authorize(Roles = "Student")]
    [HttpGet("me")]
    public async Task<IActionResult> GetMe()
    {
        var idClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(idClaim, out var studentId))
            return Unauthorized();

        var student = await _studentService.GetStudentByIdAsync(studentId);
        if (student == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(student);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        if (!User.IsInRole("Mentor"))
        {
            var idClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!int.TryParse(idClaim, out var currentId) || currentId != id)
                return Forbid();
        }

        var student = await _studentService.GetStudentByIdAsync(id, User.IsInRole("Mentor") ? UserId : null);
        if (student == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(student);
    }

    [Authorize(Roles = "Mentor")]
    [HttpPost]
    public async Task<IActionResult> Create(CreateStudentDto createStudentDto)
    {
        if (UserId <= 0) return Unauthorized();
        var createdStudent = await _studentService.AddStudentAsync(createStudentDto, UserId);
        return CreatedAtAction(nameof(GetById), new { id = createdStudent.Id }, createdStudent);
    }

    [Authorize(Roles = "Mentor")]
    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, CreateStudentDto updateStudentDto)
    {
        try
        {
            await _studentService.UpdateStudentAsync(id, updateStudentDto, UserId);
            return NoContent();
        }
        catch (Exception ex)
        {
            return NotFound(ex.Message);
        }
    }

    [Authorize(Roles = "Mentor")]
    [HttpPut("{id:int}/mentor-note")]
    public async Task<IActionResult> UpdateMentorNote(int id, [FromBody] UpdateStudentNoteDto dto)
    {
        var updated = await _studentService.UpdateMentorNoteAsync(id, dto.MentorNote, UserId);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [Authorize(Roles = "Mentor")]
    [HttpPut("{id:int}/report-permission")]
    public async Task<IActionResult> UpdateReportPermission(int id, [FromBody] UpdateReportPermissionDto dto)
    {
        var updated = await _studentService.UpdateReportSharePermissionAsync(id, dto.ReportSharePermission, UserId);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [Authorize(Roles = "Mentor")]
    [HttpPut("{id:int}/assigned-texts")]
    public async Task<IActionResult> UpdateAssignedTexts(int id, [FromBody] UpdateAssignedTextsDto dto)
    {
        if (UserId <= 0) return Unauthorized();

        var requestedIds = (dto.AssignedTextIds ?? new List<int>())
            .Where(x => x > 0)
            .Distinct()
            .ToList();

        if (requestedIds.Count > 0)
        {
            var mentorTexts = await _readingTextService.GetAllAsync(mentorId: UserId);
            var ownedIds = mentorTexts.Select(t => t.Id).ToHashSet();
            if (requestedIds.Any(textId => !ownedIds.Contains(textId)))
                return NotFound(new { message = "Seçilen metinlerden en az biri bulunamadı veya size ait değil." });
        }

        try
        {
            var updated = await _studentService.UpdateAssignedTextsAsync(id, requestedIds, UserId);
            return updated is null ? NotFound("Öğrenci bulunamadı.") : Ok(updated);
        }
        catch (DbUpdateConcurrencyException)
        {
            return AssignmentConflict();
        }
    }

    [Authorize(Roles = "Mentor")]
    [HttpPost("assigned-texts")]
    public async Task<IActionResult> AssignText([FromBody] AssignTextDto dto)
    {
        if (UserId <= 0) return Unauthorized();

        var className = dto.ClassName?.Trim();
        var studentIds = dto.StudentIds?.Distinct().ToArray();
        if (studentIds is not null
            ? studentIds.Length == 0 || studentIds.Any(id => id <= 0) || dto.ClassName is not null
            : string.IsNullOrEmpty(className))
            return BadRequest(new { message = "En az bir öğrenci veya bir sınıf seçin." });

        if (dto.TextId <= 0)
            return BadRequest(new { message = "Atanacak metni seçin." });
        if (await _readingTextService.GetByIdAsync(dto.TextId, UserId) is null)
            return NotFound(new { message = "Seçilen metin bulunamadı veya size ait değil." });

        try
        {
            var updated = await _studentService.AssignTextAsync(UserId, dto.TextId, studentIds, className);
            if (updated is null)
                return NotFound(new
                {
                    message = studentIds is null
                        ? "Seçilen sınıfta yetkiniz dahilinde öğrenci bulunamadı."
                        : "Seçilen öğrencilerden en az biri bulunamadı veya yetkiniz dışında."
                });
            return Ok(updated);
        }
        catch (DbUpdateConcurrencyException)
        {
            return AssignmentConflict();
        }
    }

    private IActionResult AssignmentConflict() =>
        Conflict(new { message = "Öğrenci bilgileri işlem sırasında değişti. Sayfayı yenileyip tekrar deneyin." });

    [Authorize(Roles = "Mentor")]
    [HttpPut("{id:int}/practice-words")]
    public async Task<IActionResult> UpdatePracticeWords(int id, [FromBody] UpdatePracticeWordsDto dto)
    {
        var updated = await _studentService.UpdatePracticeWordsAsync(id, dto.PracticeWords, UserId);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [Authorize(Roles = "Mentor")]
    [HttpPost("{id:int}/reset-pin")]
    public async Task<IActionResult> ResetPin(int id)
    {
        var updated = await _studentService.RegeneratePinAsync(id, UserId);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [Authorize(Roles = "Mentor")]
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        try
        {
            await _studentService.DeleteStudentAsync(id, UserId);
            return NoContent();
        }
        catch (Exception ex)
        {
            return NotFound(ex.Message);
        }
    }
}