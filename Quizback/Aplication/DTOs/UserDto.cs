namespace Quizback.Aplication.DTOs
{
    public class UpdateUserRequest
    {
        public string? CurrentPassword { get; set; }
        public string? NewPassword { get; set; }
        public string? Username { get; set; }
        public string? ImageBase64OrUrl { get; set; }
        public byte[]? ImageBytes { get; set; }
    }
    public class UserAnswerResponse
    {
        public int QuestionId { get; set; }
        public string QuestionText { get; set; } = string.Empty;
        public string? UserAnswer { get; set; }
        public string? CorrectAnswer { get; set; }
        public bool IsCorrect { get; set; }
    }
    public class UserProfileResponse
    {
        public int Id { get; set; }
        public string Username { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string Role { get; set; } = string.Empty;
        public byte[]? ProfilePicture { get; set; }
    }
}
