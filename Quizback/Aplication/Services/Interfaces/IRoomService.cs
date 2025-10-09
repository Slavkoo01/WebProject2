// Services/Interfaces/IRoomService.cs
using Quizback.Aplication.DTOs.Multiplayer;
using System.Net.WebSockets;

namespace Quizback.Aplication.Services.Interfaces
{
    public interface IRoomService
    {
        Task FinishAsync(string room);
        Task JoinAsync(string room, WebSocket socket, RoomUserDto user, int expectedPlayers = 2);
        Task LeaveAsync(WebSocket socket);
        Task BroadcastToRoomAsync(string room, object payload);

        Task HandleNextAsync(string room, WebSocket socket, int questionId, int[] selectedOptionIds, string? answerText);
        Task MarkLobbyReadyAsync(string room, WebSocket socket);

    }
}
