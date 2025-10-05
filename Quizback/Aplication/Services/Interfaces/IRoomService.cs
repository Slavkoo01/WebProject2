using Quizback.Aplication.DTOs.Multiplayer;
using System.Net.WebSockets;
using System.Threading.Tasks;
using System.Collections.Generic;

namespace Quizback.Aplication.Services.Interfaces
{
    public interface IRoomService
    {
        // Membership / messaging
        Task JoinAsync(string room, WebSocket socket, RoomUserDto user);
        Task LeaveAsync(WebSocket socket);
        Task BroadcastToRoomAsync(string room, object payload);

        // Attempts / resolve
        Task<int?> ResolveAttemptIdAsync(int userId);

        // Switch / fastest
        Task MarkSwitchAsync(string room, WebSocket socket);
        Task<bool> AllSwitchedAsync(string room);
        Task ResetSwitchAsync(string room);
        Task<bool> TrySetFirstSwitcherAsync(string room, int questionId, int attemptId);
        Task<bool> TrySetFirstSwitcherAsync(string room, WebSocket socket);
        Task ResetFastestForRoomAsync(string room);

        // Quiz (create & query rooms)
        Task<RoomResponse> CreateAsync(CreateRoomRequest dto, int? performingUserId = null);
        Task<RoomResponse?> GetByIdAsync(int id);
        Task<IReadOnlyList<RoomResponse>> GetAllAsync();

        // Live quiz scoring
        Task<bool> MarkSwitchAndMaybeAwardFastestAsync(string room, WebSocket socket, int? questionId = null, int? attemptId = null);
        Task<bool> ProcessAnswerAsync(string room, WebSocket socket, RoomUserDto user, int? questionId, int? attemptId);

        // Scoreboard broadcast
        Task BroadcastScoreboardForRoomAsync(string room);

        // Finish flow (per user / whole room)
        Task MarkFinishedAsync(string room, WebSocket socket);
        Task<bool> AllFinishedAsync(string room);
        Task ResetFinishedAsync(string room);              // <-- add
        Task FlushUserScoreToDbAsync(string room, int userId); // <-- add
        Task FlushScoresToDbAsync(string room);            // <-- add
        Task ResetRoomScoresAsync(string room);            // <-- add
    }
}
