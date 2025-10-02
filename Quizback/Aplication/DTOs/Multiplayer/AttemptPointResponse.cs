namespace Quizback.Aplication.DTOs.Multiplayer
{
    public class AttemptPointsResponse
    {
        public int AttemptId { get; set; }
        public decimal TotalPoints { get; set; }
        public List<QuestionPointsResponse> QuestionPoints { get; set; } = new();
    }
}
