using FluentValidation;
using YAZTEK.API.DTOs;

namespace YAZTEK.API.Validators
{
    public class MentorLoginDtoValidator : AbstractValidator<MentorLoginDto>
    {
        public MentorLoginDtoValidator()
        {
            RuleFor(x => x.FullName)
                .NotEmpty().WithMessage("Ad soyad boş olamaz.")
                .MinimumLength(2).WithMessage("Ad soyad en az 2 karakter olmalıdır.")
                .MaximumLength(80).WithMessage("Ad soyad en fazla 80 karakter olabilir.");
        }
    }
}