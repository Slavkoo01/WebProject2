namespace Quizback.Aplication.DTOs.Multiplayer
{
    public class RoomUserDto
    {
    
        public int Id { get; set; }
        public string Username { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public byte[]? ProfilePicture { get; set; }
    }
}
