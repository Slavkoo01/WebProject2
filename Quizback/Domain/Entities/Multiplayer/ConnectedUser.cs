using System.Net.WebSockets;

namespace Quizback.Domain.Entities.Multiplayer
{
    public class ConnectedUser
    {
        public WebSocket Socket { get; init; } = default!;
        public int UserId { get; init; }
        public string Username { get; init; } = string.Empty;
        public string Email { get; init; } = string.Empty;
        public byte[]? ProfilePicture { get; init; }
        public string Room { get; set; } = string.Empty;
    }
}
