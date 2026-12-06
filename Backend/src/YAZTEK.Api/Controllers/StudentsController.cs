using Microsoft.AspNetCore.Mvc;
using YAZTEK.API.DTOs;
using YAZTEK.API.Services;

namespace YAZTEK.API.Controllers;

[Route("api/[controller]")]
[ApiController]
public class StudentsController : ControllerBase
{
    private readonly IStudentService _studentService;

    public StudentsController(IStudentService studentService)
    {
        _studentService = studentService;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var students = await _studentService.GetAllStudentsAsync();
        return Ok(students);
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(int id)
    {
        var student = await _studentService.GetStudentByIdAsync(id);
        if (student == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(student);
    }

    [HttpPost]
    public async Task<IActionResult> Create(CreateStudentDto createStudentDto)
    {
        var createdStudent = await _studentService.AddStudentAsync(createStudentDto);
        return CreatedAtAction(nameof(GetById), new { id = createdStudent.Id }, createdStudent);
    }

    [HttpPut("{id}")]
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

    [HttpPut("{id}/mentor-note")]
    public async Task<IActionResult> UpdateMentorNote(int id, [FromBody] UpdateStudentNoteDto dto)
    {
        var updated = await _studentService.UpdateMentorNoteAsync(id, dto.MentorNote);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [HttpPut("{id}/report-permission")]
    public async Task<IActionResult> UpdateReportPermission(int id, [FromBody] UpdateReportPermissionDto dto)
    {
        var updated = await _studentService.UpdateReportSharePermissionAsync(id, dto.ReportSharePermission);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [HttpPut("{id}/assigned-texts")]
    public async Task<IActionResult> UpdateAssignedTexts(int id, [FromBody] UpdateAssignedTextsDto dto)
    {
        var updated = await _studentService.UpdateAssignedTextsAsync(id, dto.AssignedTextIds);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [HttpPut("{id}/practice-words")]
    public async Task<IActionResult> UpdatePracticeWords(int id, [FromBody] UpdatePracticeWordsDto dto)
    {
        var updated = await _studentService.UpdatePracticeWordsAsync(id, dto.PracticeWords);
        if (updated == null)
            return NotFound("Öğrenci bulunamadı.");

        return Ok(updated);
    }

    [HttpDelete("{id}")]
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