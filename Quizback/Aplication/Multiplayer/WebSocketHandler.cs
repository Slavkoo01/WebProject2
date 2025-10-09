using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Aplication.DTOs.Multiplayer;

namespace Quizback.Aplication.Multiplayer
{
    public class WebSocketHandler
    {
        private readonly RequestDelegate _next;
        private readonly IRoomService _roomService;

        public WebSocketHandler(RequestDelegate next, IRoomService roomService)
        {
            _next = next;
            _roomService = roomService;
        }

        public async Task InvokeAsync(HttpContext context)
        {
            if (!context.WebSockets.IsWebSocketRequest)
            {
                await _next(context);
                return;
            }

            using var socket = await context.WebSockets.AcceptWebSocketAsync();
            await HandleSocketAsync(context, socket);
        }

        private async Task HandleSocketAsync(HttpContext ctx, WebSocket socket)
        {
            var buffer = new byte[4096];
            var jsonOptions = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };

            try
            {
                while (socket.State == WebSocketState.Open)
                {
                    var res = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), CancellationToken.None);
                    if (res.MessageType == WebSocketMessageType.Close) break;

                    var raw = Encoding.UTF8.GetString(buffer, 0, res.Count);
                    JsonDocument doc;
                    try { doc = JsonDocument.Parse(raw); } catch { continue; }

                    var root = doc.RootElement;
                    var type = root.TryGetProperty("type", out var tEl) ? (tEl.GetString() ?? "") : "";

                    switch (type)
                    {
                        case "join":
                            {
                                var room = root.TryGetProperty("room", out var rEl) ? rEl.GetString() ?? "default" : "default";
                                var user = root.TryGetProperty("user", out var uEl)
                                    ? (JsonSerializer.Deserialize<RoomUserDto>(uEl.GetRawText(), jsonOptions) ?? new RoomUserDto())
                                    : new RoomUserDto();

                                var expected = root.TryGetProperty("expectedPlayers", out var eEl) &&
                                               eEl.ValueKind == JsonValueKind.Number &&
                                               eEl.TryGetInt32(out var exp)
                                    ? Math.Max(2, exp)
                                    : 2;

                                await _roomService.JoinAsync(room, socket, user, expected);
                                break;
                            }

                        case "leave":
                            await _roomService.LeaveAsync(socket);
                            break;

                        case "lobby_ready":
                            {
                                var room = root.TryGetProperty("room", out var rEl) ? rEl.GetString() ?? "default" : "default";
                                await _roomService.MarkLobbyReadyAsync(room, socket);
                                break;
                            }

                        case "next":
                            {
                                var room = root.TryGetProperty("room", out var rEl) ? rEl.GetString() ?? "default" : "default";
                                var questionId = root.TryGetProperty("questionId", out var qEl) && qEl.ValueKind == JsonValueKind.Number && qEl.TryGetInt32(out var qv) ? qv : 0;

                                var selected = root.TryGetProperty("selectedOptionIds", out var soEl) && soEl.ValueKind == JsonValueKind.Array
                                    ? soEl.EnumerateArray().Where(v => v.ValueKind == JsonValueKind.Number).Select(v => v.GetInt32()).ToArray()
                                    : Array.Empty<int>();

                                var answerText = root.TryGetProperty("answerText", out var atEl) && atEl.ValueKind == JsonValueKind.String ? atEl.GetString() : null;

                                await _roomService.HandleNextAsync(room, socket, questionId, selected, answerText);
                                break;
                            }

                        case "finish":
                            {
                                var room = root.TryGetProperty("room", out var rEl) ? rEl.GetString() ?? "default" : "default";
                                await _roomService.FinishAsync(room);
                                break;
                            }

                        default:
                            // ignore unknowns
                            break;
                    }
                }
            }
            finally
            {
                await _roomService.LeaveAsync(socket);
                if (socket.State != WebSocketState.Closed)
                    await socket.CloseAsync(WebSocketCloseStatus.NormalClosure, "closed", CancellationToken.None);
            }
        }
    }
}
