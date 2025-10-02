using Quizback.Domain.Enums;

namespace Quizback.Domain.Entities.Quiz
{
    public class Question
    {
        public int Id { get; set; }
        public string Text { get; set; } = string.Empty;
        public QuestionType Type { get; set; }
        public int QuizId { get; set; }
        public Quiz Quiz { get; set; } = null!;
        public ICollection<QuestionAnswerOption> AnswerOptions { get; set; } = new List<QuestionAnswerOption>();

        public ICollection<AttemptAnswer> AttemptAnswers { get; set; } = new List<AttemptAnswer>();
    }
}
