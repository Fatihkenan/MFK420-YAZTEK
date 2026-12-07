using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using YAZTEK.API.DTOs;
using YAZTEK.API.Services;

namespace YAZTEK.API.Controllers;

[Authorize]
[Route("api/[controller]")]
[ApiController]
public class StudentsController : ControllerBase
{
    private readonly IStudentService _studentService;

    public StudentsController(IStudentService studentService)
    {
        _studentService = studentService;
    }

    [Authorize(Roles = "Mentor")]
    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var students = await _studentService.GetAllStudentsAsync();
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

        var student = await _studentService.GetStudentByIdAsync(id);
        if (student == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(student);
    }

    [Authorize(Roles = "Mentor")]
    [HttpPost]
    public async Task<IActionResult> Create(CreateStudentDto createStudentDto)
    {
        var createdStudent = await _studentService.AddStudentAsync(createStudentDto);
        return CreatedAtAction(nameof(GetById), new { id = createdStudent.Id }, createdStudent);
    }

    [Authorize(Roles = "Mentor")]
    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, CreateStudentDto updateStudentDto)
    {
        try
        {
            await _studentService.UpdateStudentAsync(id, updateStudentDto);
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
        var updated = await _studentService.UpdateMentorNoteAsync(id, dto.MentorNote);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [Authorize(Roles = "Mentor")]
    [HttpPut("{id:int}/report-permission")]
    public async Task<IActionResult> UpdateReportPermission(int id, [FromBody] UpdateReportPermissionDto dto)
    {
        var updated = await _studentService.UpdateReportSharePermissionAsync(id, dto.ReportSharePermission);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [Authorize(Roles = "Mentor")]
    [HttpPut("{id:int}/assigned-texts")]
    public async Task<IActionResult> UpdateAssignedTexts(int id, [FromBody] UpdateAssignedTextsDto dto)
    {
        var updated = await _studentService.UpdateAssignedTextsAsync(id, dto.AssignedTextIds);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [Authorize(Roles = "Mentor")]
    [HttpPut("{id:int}/practice-words")]
    public async Task<IActionResult> UpdatePracticeWords(int id, [FromBody] UpdatePracticeWordsDto dto)
    {
        var updated = await _studentService.UpdatePracticeWordsAsync(id, dto.PracticeWords);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [Authorize(Roles = "Mentor")]
    [HttpPost("{id:int}/reset-pin")]
    public async Task<IActionResult> ResetPin(int id)
    {
        var updated = await _studentService.RegeneratePinAsync(id);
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
            await _studentService.DeleteStudentAsync(id);
            return NoContent();
        }
        catch (Exception ex)
        {
            return NotFound(ex.Message);
        }
    }
}