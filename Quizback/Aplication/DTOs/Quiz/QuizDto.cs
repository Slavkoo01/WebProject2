using Quizback.Domain.Enums;

namespace Quizback.Aplication.DTOs.Quiz
{
    public record CreateQuizRequest(
    string Title,
    string? Description,
    QuizDifficulty Difficulty,
    List<QuizCategory> Categories,
    TimeSpan TimeLimit
);
    public record UpdateQuizRequest(
    string Title,
    string? Description,
    QuizDifficulty Difficulty,
    List<QuizCategory> Categories,
    TimeSpan TimeLimit
);
    public class GetQuizResponse
    {
        public int Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public int NumberOfQuestions { get; set; }
        public QuizDifficulty Difficulty { get; set; }
        public List<QuizCategory> Categories { get; set; } = new();
        public TimeSpan TimeLimit { get; set; }
    }
}
