using Quizback.Domain.Enums;

namespace Quizback.Aplication.DTOs.Quiz
{
    public class CreateQuestionRequest
    {
        public string Text { get; set; } = string.Empty;
        public QuestionType Type { get; set; }
        public int QuizId { get; set; }
        public string? CorrectAnswerText { get; set; }
        public List<CreateAnswerOptionRequest> AnswerOptions { get; set; } = new();
    }
    
    public class UpdateQuestionRequest : CreateQuestionRequest { }

    public class GetQuestionResponse
    {
        public int Id { get; set; }
        public string Text { get; set; } = string.Empty;
        public QuestionType Type { get; set; }
        public List<AnswerOptionDto> AnswerOptions { get; set; } = new();
        public string? CorrectAnswerText { get; set; }
    }

    public class QuestionResultResponse
    {
        public int QuestionId { get; set; }
        public string QuestionText { get; set; } = string.Empty;
        public string UserAnswer { get; set; } = string.Empty;
        public string CorrectAnswer { get; set; } = string.Empty;
        public int[] CorrectOptionIds { get; set; } = Array.Empty<int>();
        public int[] UserSelectedOptionIds { get; set; } = Array.Empty<int>();
        public bool IsCorrect { get; set; }
    }

}
