using FluentValidation;
using FluentValidation.AspNetCore;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using YAZTEK.API.Persistence;
using YAZTEK.API.Repositories;
using YAZTEK.API.Services;
using YAZTEK.API.Validators;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        policy.WithOrigins("http://localhost:5173", "http://localhost:5174", "http://localhost:3000")
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

builder.Services.AddFluentValidationAutoValidation();
builder.Services.AddValidatorsFromAssemblyContaining<CreateStudentDtoValidator>();

builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = JwtTokenService.GetTokenValidationParameters(builder.Configuration);
    });
builder.Services.AddAuthorization();

builder.Services.AddScoped<IStudentRepository, StudentRepository>();
builder.Services.AddScoped<IStudentService, StudentService>();
builder.Services.AddScoped<IReadingTextRepository, ReadingTextRepository>();
builder.Services.AddScoped<IReadingTextService, ReadingTextService>();
builder.Services.AddScoped<IMentorRepository, MentorRepository>();
builder.Services.AddScoped<IMentorService, MentorService>();
builder.Services.AddScoped<IComprehensionService, ComprehensionService>();

var inferenceBaseUrl = builder.Configuration["InferenceService:BaseUrl"] ?? "http://127.0.0.1:8000";
builder.Services.AddHttpClient<IReadingAnalysisService, ReadingAnalysisService>(client =>
{
    client.BaseAddress = new Uri(inferenceBaseUrl);
    client.Timeout = TimeSpan.FromMinutes(4);
});

builder.Services.AddDbContext<YaztekDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseHttpsRedirection();
}

app.UseCors("AllowFrontend");

app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/api/health", () => Results.Ok(new { status = "ok", application = "YAZTEK" }));
app.MapControllers();

app.Run();