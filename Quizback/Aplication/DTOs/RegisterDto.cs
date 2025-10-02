using System.ComponentModel.DataAnnotations;

namespace Quizback.Aplication.DTOs
{
    public class RegisterUserRequest
    {
        [Required]
        [EmailAddress]
        [MaxLength(255)]
        public required string Email { get; set; }

        [Required]
        [MaxLength(255)]
        public required string Username { get; set; }

        [Required]
        [MinLength(6)]
        public required string Password { get; set; }
    }
}
