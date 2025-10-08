// Services/Interfaces/IRoomService.cs
using Quizback.Aplication.DTOs.Multiplayer;
using System.Net.WebSockets;

namespace Quizback.Aplication.Services.Interfaces
{
    public interface IRoomService
    {
        Task JoinAsync(string room, WebSocket socket, RoomUserDto user);
        Task LeaveAsync(WebSocket socket);
        Task<IReadOnlyList<RoomUserDto>> GetUsersAsync(string room);
        Task BroadcastToRoomAsync(string room, object payload, WebSocket? except = null);

        Task<(bool isCorrect, bool gotFastest, int totalScore, bool allReady, bool hasNext, int? nextQuestionId)>
            HandleNextAsync(string room, WebSocket socket, int questionId, int[] selectedOptionIds, string? answerText);

        Task FinalizeAndPersistAsync(string room);
    }
}
