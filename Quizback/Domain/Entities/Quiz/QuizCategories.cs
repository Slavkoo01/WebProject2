using Quizback.Domain.Enums;

namespace Quizback.Domain.Entities.Quiz
{
    public class QuizCategories
    {
        public int QuizId { get; set; }
        public Quiz Quiz { get; set; } = null!;
        public QuizCategory Category { get; set; }
    }
}
