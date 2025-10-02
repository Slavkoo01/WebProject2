namespace Quizback.Domain.Entities.Quiz
{
    public class AttemptAnswer
    {
        public int Id { get; set; }

        public int AttemptId { get; set; }
        public QuizAttempt? Attempt { get; set; }

        public int QuestionId { get; set; }
        public Question? Question { get; set; }

        public int[]? AnswerOptionId { get; set; }

        public string? AnswerText { get; set; }

        public bool IsCorrect { get; set; }
        public decimal PointsAwarded { get; set; } = 0m;

        public DateTime AnsweredAt { get; set; } = DateTime.UtcNow;

        //Live Quiz
        public bool IsFastest { get; set; } = false;

    }
}
