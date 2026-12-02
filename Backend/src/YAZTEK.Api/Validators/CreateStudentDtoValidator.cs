using FluentValidation;
using YAZTEK.API.DTOs;

namespace YAZTEK.API.Validators
{
    public class CreateStudentDtoValidator : AbstractValidator<CreateStudentDto>
    {
        public CreateStudentDtoValidator()
        {
            RuleFor(x => x.FirstName)
                .NotEmpty().WithMessage("Öğrenci adı boş olamaz.")
                .MaximumLength(80).WithMessage("Ad en fazla 80 karakter olabilir.");

            RuleFor(x => x.LastName)
                .MaximumLength(80).WithMessage("Soyad en fazla 80 karakter olabilir.");

            RuleFor(x => x.ClassName)
                .MaximumLength(20).WithMessage("Sınıf bilgisi en fazla 20 karakter olabilir.");

            RuleFor(x => x.Age)
                .InclusiveBetween(5, 18).WithMessage("Yaş 5 ile 18 arasında olmalıdır.");

            RuleFor(x => x.GradeLevel)
                .InclusiveBetween(0, 12).WithMessage("Sınıf seviyesi 0 ile 12 arasında olmalıdır.");

            RuleFor(x => x.StudentNumber)
                .MaximumLength(50).WithMessage("Öğrenci numarası en fazla 50 karakter olabilir.");
        }
    }
}