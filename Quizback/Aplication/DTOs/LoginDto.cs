using System.ComponentModel.DataAnnotations;

namespace Quizback.Aplication.DTOs
{
    public class LoginUserRequest
    {
        [MaxLength(255)]
        public required string EmailOrUsername { get; set; }

        [Required]
        [MinLength(6)]
        public required string Password { get; set; }
    }
}
