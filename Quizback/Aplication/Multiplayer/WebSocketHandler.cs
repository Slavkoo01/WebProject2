// Middleware/WebSocketHandler.cs
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Quizback.Aplication.DTOs.Multiplayer;
using Quizback.Aplication.Services.Interfaces;

namespace Quizback.Aplication.Multiplayer
{
    public class WebSocketHandler
    {
        private readonly RequestDelegate _next;
        private readonly IRoomService _roomService;
        private static readonly JsonSerializerOptions _json = new() { PropertyNameCaseInsensitive = true };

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
            var buffer = new byte[4 * 1024];

            async Task SendJson(object o)
            {
                var json = JsonSerializer.Serialize(o, _json);
                var bytes = Encoding.UTF8.GetBytes(json);
                await socket.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None);
            }

            try
            {
                while (socket.State == WebSocketState.Open)
                {
                    var result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), CancellationToken.None);
                    if (result.MessageType == WebSocketMessageType.Close) break;

                    var raw = Encoding.UTF8.GetString(buffer, 0, result.Count);
                    JsonDocument? doc = null;
                    try { doc = JsonDocument.Parse(raw); } catch { continue; }

                    var root = doc.RootElement;
                    var type = root.TryGetProperty("type", out var tEl) ? (tEl.GetString() ?? "") : "";

                    switch (type)
                    {
                        case "join":
                            {
                                var room = root.TryGetProperty("room", out var rEl) ? (rEl.GetString() ?? "default") : "default";
                                RoomUserDto user = new();
                                if (root.TryGetProperty("user", out var uEl))
                                    user = JsonSerializer.Deserialize<RoomUserDto>(uEl.GetRawText(), _json) ?? new RoomUserDto();

                                await _roomService.JoinAsync(room, socket, user);
                                break;
                            }

                        case "leave":
                            {
                                await _roomService.LeaveAsync(socket);
                                break;
                            }

                        case "message":
                            {
                                var room = root.TryGetProperty("room", out var rEl) ? (rEl.GetString() ?? "default") : "default";
                                var text = root.TryGetProperty("text", out var tx) ? (tx.GetString() ?? "") : "";
                                var from = root.TryGetProperty("from", out var fr) ? (fr.GetString() ?? "") : "";
                                await _roomService.BroadcastToRoomAsync(room, new { type = "message", text, from });
                                break;
                            }

                        case "next":
                            {
                                var room = root.TryGetProperty("room", out var rEl) ? (rEl.GetString() ?? "default") : "default";
                                var qid = root.TryGetProperty("questionId", out var qEl) && qEl.ValueKind == JsonValueKind.Number ? qEl.GetInt32() : 0;

                                int[] selected = Array.Empty<int>();
                                if (root.TryGetProperty("selectedOptionIds", out var sEl) && sEl.ValueKind == JsonValueKind.Array)
                                    selected = sEl.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.Number).Select(e => e.GetInt32()).ToArray();

                                var answerText = root.TryGetProperty("answerText", out var aEl) && aEl.ValueKind == JsonValueKind.String ? aEl.GetString() : null;

                                var (isCorrect, gotFastest, totalScore, allReady, hasNext, _) =
                                    await _roomService.HandleNextAsync(room, socket, qid, selected, answerText);

                                await SendJson(new { type = "next_ack", questionId = qid, isCorrect, gotFastest, totalScore, allReady });
                                break;
                            }

                        case "ping":
                            {
                                var t = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                                await SendJson(new { type = "pong", t });
                                break;
                            }

                        default:
                            await SendJson(new { type = "error", message = $"Unknown type '{type}'." });
                            break;
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine("[WS] error: " + ex);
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
