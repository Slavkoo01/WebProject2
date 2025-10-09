namespace Quizback.Aplication.DTOs.Quiz
{
    public class AttemptHistoryResponse
    {
        public int AttemptId { get; set; }
        public string QuizTitle { get; set; } = string.Empty;
        public DateTime CompletedAt { get; set; }
        public double Percentage { get; set; }
        public decimal Score { get; set; }


        public int? UserId { get; set; }
        public string? UserEmail { get; set; }
    }
    public class LeaderboardEntryResponse
    {
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public decimal Score { get; set; }
        public double Percentage { get; set; }
        public DateTime CompletedAt { get; set; }
        public int Rank { get; set; }
    }
    public class QuizResultResponse
    {
        public int QuizId { get; set; }
        public int AttemptId { get; set; }
        public string QuizTitle { get; set; } = string.Empty;
        public int TotalQuestions { get; set; }
        public int CorrectAnswers { get; set; }
        public double Percentage { get; set; }
        public decimal Score { get; set; }
        public TimeSpan Duration { get; set; }
        public List<QuestionResultResponse> QuestionResults { get; set; } = new();
    }
    public class StartQuizAttemptResponse
    {
        public int AttemptId { get; set; }
        public DateTime StartTime { get; set; }
    }

    public class UserAttemptHistoryResponse
    {
        public int AttemptId { get; set; }
        public string QuizTitle { get; set; } = string.Empty;
        public DateTime CompletedAt { get; set; }
        public double Percentage { get; set; }
        public decimal Score { get; set; }
    }
}
