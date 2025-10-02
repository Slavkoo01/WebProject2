namespace Quizback.Aplication.DTOs
{
    public class AnswerOptionDto
    {
        public int Id { get; set; }
        public string Text { get; set; } = string.Empty;
        public bool? IsCorrect { get; set; }
    }
    public class CreateAnswerOptionRequest
    {
        public string Text { get; set; } = string.Empty;
        public bool? IsCorrect { get; set; }
    }
}
