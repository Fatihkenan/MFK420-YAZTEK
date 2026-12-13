using FluentValidation;
using YAZTEK.API.DTOs;

namespace YAZTEK.API.Validators
{
    public class CreateReadingTextDtoValidator : AbstractValidator<CreateReadingTextDto>
    {
        public CreateReadingTextDtoValidator()
        {
            RuleFor(x => x.Title)
                .NotEmpty().WithMessage("Metin başlığı boş olamaz.")
                .MaximumLength(200).WithMessage("Başlık en fazla 200 karakter olabilir.");

            RuleFor(x => x.Content)
                .NotEmpty().WithMessage("Okuma metni içeriği boş olamaz.")
                .MinimumLength(10).WithMessage("Metin içeriği en az 10 karakter olmalıdır.");

            RuleFor(x => x.Level)
                .NotEmpty().WithMessage("Düzey seçilmelidir.")
                .Must(level => new[] { "Kolay", "Orta", "Zor" }.Contains(level))
                .WithMessage("Düzey yalnızca Kolay, Orta veya Zor olabilir.");

            RuleFor(x => x.Grade)
                .MaximumLength(30).WithMessage("Sınıf bilgisi en fazla 30 karakter olabilir.");

            RuleFor(x => x.GradeLevel)
                .InclusiveBetween(0, 4).WithMessage("Sınıf seviyesi 1, 2, 3 veya 4 olmalıdır.");

            RuleFor(x => x.MentorNote)
                .MaximumLength(500).WithMessage("Mentör notu en fazla 500 karakter olabilir.");
        }
    }
}