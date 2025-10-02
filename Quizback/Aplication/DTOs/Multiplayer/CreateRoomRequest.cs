namespace Quizback.Aplication.DTOs.Multiplayer
{
    public class CreateRoomRequest
    {
        public string Name { get; set; } = string.Empty;
        public int QuizId { get; set; }
        public string QuizTitle { get; set; } = string.Empty;
        public DateTime? StartAt { get; set; }
    }
}
