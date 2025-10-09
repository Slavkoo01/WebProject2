namespace Quizback.Domain.Entities.Multiplayer
{
    public class Room
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public int QuizId { get; set; }
        public string QuizTitle { get; set; } = string.Empty;
        public DateTime? StartAt { get; set; }
        public bool IsOcuppied { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}
