using Quizback.Domain.Entities.Users;
namespace Quizback.Domain.Entities.Quiz

{
    public class QuizAttempt
    {
        public int Id { get; set; }

        public int UserId { get; set; }
        public User? User { get; set; }

        public int QuizId { get; set; }
        public Quiz? Quiz { get; set; }

        public DateTime StartTime { get; set; }
        public DateTime? EndTime { get; set; }

        public int? DurationSeconds { get; set; }

        public int TotalQuestions { get; set; }
        public int CorrectAnswers { get; set; }

        public decimal Score { get; set; }

        public double? Percentage { get; set; }

        public bool IsCompleted { get; set; } = false;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public ICollection<AttemptAnswer> AttemptAnswers { get; set; } = new List<AttemptAnswer>();
    }
}
