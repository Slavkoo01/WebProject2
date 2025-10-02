namespace Quizback.Aplication.DTOs.Multiplayer
{
    public class QuestionPointsResponse
    {
        public int QuestionId { get; set; }
        public decimal PointsAwarded { get; set; }
        public bool IsCorrect { get; set; }
    }
}
