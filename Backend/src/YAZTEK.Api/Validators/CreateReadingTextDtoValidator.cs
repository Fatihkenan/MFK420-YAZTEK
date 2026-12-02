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

            RuleFor(x => x.GradeLevel)
                .InclusiveBetween(1, 12).WithMessage("Sınıf seviyesi 1 ile 12 arasında olmalıdır.");
        }
    }
}