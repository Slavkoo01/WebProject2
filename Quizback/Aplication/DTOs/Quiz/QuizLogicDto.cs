namespace Quizback.Aplication.DTOs.Quiz
{
    public class FinishQuizAttemptRequest
    {
        public int AttemptId { get; set; }
        public List<SaveAnswerRequest> Answers { get; set; } = new();
    }
    public class SaveAnswerRequest
    {
        public int QuestionId { get; set; }
        public int[]? AnswerOptionId { get; set; }
        public List<int>? SelectedOptionIds { get; set; }
        public string? AnswerText { get; set; }
    }
    public class StartQuizAttemptRequest
    {
        public int QuizId { get; set; }
        public int UserId { get; set; }
    }
}
