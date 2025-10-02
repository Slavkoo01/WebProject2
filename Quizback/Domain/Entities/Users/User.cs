using Quizback.Domain.Entities.Quiz;
using Quizback.Domain.Enums;

namespace Quizback.Domain.Entities.Users
{
    public class User
    {
        public int Id { get; set; }
        public required string Username { get; set; }
        public required string Email { get; set; }
        public required string PasswordHash { get; set; }
        public UserRole Role { get; set; } = UserRole.User;
        public byte[]? ProfilePicture { get; set; }

        public ICollection<QuizAttempt> QuizAttempts { get; set; } = new List<QuizAttempt>();
    }
}
