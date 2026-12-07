using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using YAZTEK.API.Entities;
using YAZTEK.API.Persistence;
using YAZTEK.API.Services;

namespace YAZTEK.API.Controllers;

public class MentorAuthRequest
{
    public string FullName { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
}

public class StudentPinLoginRequest
{
    public string FullName { get; set; } = string.Empty;
    public string Pin { get; set; } = string.Empty;
}

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private static readonly CultureInfo TrCulture = CultureInfo.GetCultureInfo("tr-TR");
    private static readonly PasswordHasher<Mentor> PasswordHasher = new();

    private readonly YaztekDbContext _db;
    private readonly JwtTokenService _jwt;
    private readonly IStudentService _studentService;

    public AuthController(
        YaztekDbContext db,
        JwtTokenService jwt,
        IStudentService studentService)
    {
        _db = db;
        _jwt = jwt;
        _studentService = studentService;
    }

    [AllowAnonymous]
    [HttpPost("mentor/register")]
    public async Task<IActionResult> RegisterMentor([FromBody] MentorAuthRequest request)
    {
        var cleanName = CollapseSpaces(request.FullName);
        if (cleanName.Length < 2)
            return BadRequest(new { message = "Öğretmen adı en az 2 karakter olmalıdır." });
        if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 4)
            return BadRequest(new { message = "Şifre en az 4 karakter olmalıdır." });

        var normName = NormalizeTr(cleanName);
        var mentors = await _db.Set<Mentor>().ToListAsync();
        if (mentors.Any(m => NormalizeTr(m.FullName) == normName))
            return Conflict(new { message = "Bu isimle kayıtlı bir öğretmen zaten var. Giriş yap sekmesini kullanın." });

        var mentor = new Mentor
        {
            FullName = cleanName,
            CreatedAt = DateTime.UtcNow
        };
        mentor.PasswordHash = PasswordHasher.HashPassword(mentor, request.Password);

        _db.Set<Mentor>().Add(mentor);
        await _db.SaveChangesAsync();

        var token = _jwt.CreateToken(mentor.Id, mentor.FullName, "Mentor");
        return Ok(new
        {
            token,
            role = "mentor",
            profile = new { id = mentor.Id, name = mentor.FullName }
        });
    }

    [AllowAnonymous]
    [HttpPost("mentor/login")]
    public async Task<IActionResult> LoginMentor([FromBody] MentorAuthRequest request)
    {
        var cleanName = CollapseSpaces(request.FullName);
        if (cleanName.Length < 2 || string.IsNullOrWhiteSpace(request.Password))
            return BadRequest(new { message = "Ad soyad ve şifre gereklidir." });

        var normName = NormalizeTr(cleanName);
        var mentors = await _db.Set<Mentor>().ToListAsync();
        var mentor = mentors.FirstOrDefault(m => NormalizeTr(m.FullName) == normName);

        if (mentor is null)
            return Unauthorized(new { message = "Bu isimle kayıtlı öğretmen bulunamadı. Yeni kayıt oluşturabilirsiniz." });

        // Eski şifresiz kayıtların ilk girişte şifresini belirlemesine izin ver
        if (string.IsNullOrWhiteSpace(mentor.PasswordHash))
        {
            if (request.Password.Length < 4)
                return BadRequest(new { message = "İlk giriş için en az 4 karakterli bir şifre belirleyin." });

            mentor.PasswordHash = PasswordHasher.HashPassword(mentor, request.Password);
            await _db.SaveChangesAsync();
        }
        else
        {
            var verify = PasswordHasher.VerifyHashedPassword(mentor, mentor.PasswordHash, request.Password);
            if (verify == PasswordVerificationResult.Failed)
                return Unauthorized(new { message = "Ad soyad veya şifre hatalı." });
        }

        var token = _jwt.CreateToken(mentor.Id, mentor.FullName, "Mentor");
        return Ok(new
        {
            token,
            role = "mentor",
            profile = new { id = mentor.Id, name = mentor.FullName }
        });
    }

    [AllowAnonymous]
    [HttpPost("student/login")]
    public async Task<IActionResult> LoginStudent([FromBody] StudentPinLoginRequest request)
    {
        var cleanName = CollapseSpaces(request.FullName);
        var cleanPin = (request.Pin ?? string.Empty).Trim();

        if (cleanName.Length < 2)
            return BadRequest(new { message = "Lütfen ad soyadını yaz." });
        if (!Regex.IsMatch(cleanPin, @"^\d{4}$"))
            return BadRequest(new { message = "Giriş kodu 4 rakamdan oluşmalıdır." });

        var normName = NormalizeTr(cleanName);
        var students = await _db.Set<Student>().ToListAsync();
        var student = students.FirstOrDefault(s =>
            NormalizeTr($"{s.FirstName} {s.LastName}") == normName);

        if (student is null)
            return Unauthorized(new { message = "Öğrenci kaydı bulunamadı. Öğretmeninden seni listeye eklemesini iste." });

        var expectedPin = string.IsNullOrWhiteSpace(student.LoginPin) ? "1234" : student.LoginPin.Trim();
        if (!string.Equals(expectedPin, cleanPin, StringComparison.Ordinal))
            return Unauthorized(new { message = "Giriş kodu (PIN) hatalı. Kodunu öğretmeninden kontrol edebilirsin." });

        if (string.IsNullOrWhiteSpace(student.LoginPin))
        {
            student.LoginPin = expectedPin;
            await _db.SaveChangesAsync();
        }

        var dto = await _studentService.GetStudentByIdAsync(student.Id);
        var fullName = dto?.FullName ?? cleanName;
        var token = _jwt.CreateToken(student.Id, fullName, "Student");

        return Ok(new
        {
            token,
            role = "ogrenci",
            student = dto
        });
    }

    private static string CollapseSpaces(string? value)
        => Regex.Replace((value ?? string.Empty).Trim(), @"\s+", " ");

    private static string NormalizeTr(string? value)
        => CollapseSpaces(value).ToLower(TrCulture);
}