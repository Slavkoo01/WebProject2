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
            var buffer = new byte[4 * 1024];
            var jsonOptions = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };

            async Task SendJsonAsync(WebSocket s, object payload)
            {
                try
                {
                    var bytes = JsonSerializer.Serialize(payload, jsonOptions);
                    var arr = Encoding.UTF8.GetBytes(bytes);
                    await s.SendAsync(new ArraySegment<byte>(arr), WebSocketMessageType.Text, true, CancellationToken.None);
                }
                catch (Exception ex)
                {
                    Console.WriteLine("[WS] SendJsonAsync error: " + ex);
                }
            }

            try
            {
                while (socket.State == WebSocketState.Open)
                {
                    var result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), CancellationToken.None);
                    if (result.MessageType == WebSocketMessageType.Close) break;

                    var msgRaw = Encoding.UTF8.GetString(buffer, 0, result.Count);

                    // UPADLJIVO: raw message + socket identity
                    try
                    {
                        Console.WriteLine($"[WS] RECEIVED RAW message at {DateTime.UtcNow:O} socketHash={socket.GetHashCode()} remote={ctx.Connection.RemoteIpAddress} raw={msgRaw}");
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine("[WS] Failed to log raw message: " + ex);
                    }

                    using var doc = JsonDocument.Parse(msgRaw);
                    var root = doc.RootElement;
                    var type = root.GetProperty("type").GetString();

                    if (type == "join")
                    {
                        var room = root.GetProperty("room").GetString() ?? "default";
                        var userEl = root.GetProperty("user");
                        var user = JsonSerializer.Deserialize<RoomUserDto>(userEl.GetRawText(), jsonOptions) ?? new RoomUserDto();

                        Console.WriteLine($"[WS] JOIN socketHash={socket.GetHashCode()} user={user.Username}({user.Id}) room={room}");
                        await _roomService.JoinAsync(room, socket, user);
                    }
                    else if (type == "leave")
                    {
                        Console.WriteLine($"[WS] LEAVE socketHash={socket.GetHashCode()}");
                        await _roomService.LeaveAsync(socket);
                    }
                    else if (type == "message")
                    {
                        var room = root.GetProperty("room").GetString() ?? "default";
                        var text = root.GetProperty("text").GetString() ?? string.Empty;
                        var payload = new { type = "message", text, from = root.GetProperty("from").GetString() };
                        Console.WriteLine($"[WS] message from socketHash={socket.GetHashCode()} room={room} text={text}");
                        await _roomService.BroadcastToRoomAsync(room, payload);
                    }
                    else if (type == "finish")
                    {
                        var room = root.GetProperty("room").GetString() ?? "default";
                        RoomUserDto user = null;
                        if (root.TryGetProperty("user", out var uEl))
                            user = JsonSerializer.Deserialize<RoomUserDto>(uEl.GetRawText(), jsonOptions);

                        if (user != null)
                        {
                            await _roomService.MarkFinishedAsync(room, socket);
                            await _roomService.FlushUserScoreToDbAsync(room, user.Id);   // <-- per-user flush

                            if (await _roomService.AllFinishedAsync(room))
                            {
                                await _roomService.FlushScoresToDbAsync(room);           // <-- whole room flush (idempotent)
                                await _roomService.ResetFinishedAsync(room);
                                await _roomService.ResetRoomScoresAsync(room);           // optional: prep for next game
                            }
                        }
                    }

                    else if (type == "switch")
                    {
                        var room = root.GetProperty("room").GetString() ?? "default";
                        var userEl = root.GetProperty("user");
                        var user = JsonSerializer.Deserialize<RoomUserDto>(userEl.GetRawText(), jsonOptions) ?? new RoomUserDto();



                        Console.WriteLine($"[WS] SWITCH from user {user.Username} (id={user.Id}) socketHash={socket.GetHashCode()} in room '{room}' at {DateTime.UtcNow:O}");

                        // 1) mark this socket as switched (in-memory)
                        await _roomService.MarkSwitchAsync(room, socket);

                        // 2) parse optional questionId / attemptId
                        int? questionId = null;
                        if (root.TryGetProperty("questionId", out var qEl) && qEl.ValueKind == JsonValueKind.Number && qEl.TryGetInt32(out var qv))
                            questionId = qv;

                        int? attemptId = null;
                        if (root.TryGetProperty("attemptId", out var aEl) && aEl.ValueKind == JsonValueKind.Number && aEl.TryGetInt32(out var av))
                            attemptId = av;

                        // 3) Try to set this socket as FIRST switcher for the room.
                        bool isFirstSwitcher = false;
                        bool firstIsCorrect = false;

                        try
                        {
                            if (questionId.HasValue && attemptId.HasValue)
                            {
                                isFirstSwitcher = await _roomService.TrySetFirstSwitcherAsync(room, questionId.Value, attemptId.Value);
                            }
                            else
                            {
                                // fallback for older clients
                                isFirstSwitcher = await _roomService.TrySetFirstSwitcherAsync(room, questionId ?? -1, 0);
                            }
                            // IMPORTANT: Only the first switcher should trigger the award attempt.
                            if (isFirstSwitcher)
                            {
                                try
                                {
                                    // Use the authoritative path that we already hardened (ProcessAnswerAsync)
                                    // It returns bool = wasCorrect
                                    firstIsCorrect = await _roomService.ProcessAnswerAsync(room, socket, user, questionId, attemptId);
                                }
                                catch (Exception ex)
                                {
                                    Console.WriteLine($"[WS] Error in ProcessAnswerAsync (first): {ex}");
                                }
                            }
                        }
                        catch (Exception ex)
                        {
                            Console.WriteLine($"[WS] Error while handling first-switcher logic: {ex}");
                        }

                        // 4) Check if all switched and broadcast appropriate payloads.
                        var allReady = await _roomService.AllSwitchedAsync(room);
                        Console.WriteLine($"[WS] AllSwitched? {allReady} (room={room})");

                        if (allReady)
                        {
                            var evtId = Guid.NewGuid().ToString();
                            var payload = new
                            {
                                type = "switch_done",
                                text = "Prebačeno! 🎉",
                                eventId = evtId
                            };

                            // send switch_done to local clients
                            await _roomService.BroadcastToRoomAsync(room, payload);

                            // reset per-round state (clears switched set, first-switcher and fastest indicator)
                            await _roomService.ResetSwitchAsync(room);
                            await _roomService.ResetFastestForRoomAsync(room);

                            // === NEW: force authoritative scoreboard snapshot broadcast for the room ===
                            // This forces all connected clients on THIS instance to receive an authoritative scoreboard_update
                            // (if your RoomService implements cross-instance propagation (Redis/pubsub) then other instances will also broadcast)
                            try
                            {
                                await _roomService.BroadcastScoreboardForRoomAsync(room);
                                Console.WriteLine($"[WS] BroadcastScoreboardForRoomAsync called for room={room}");
                            }
                            catch (Exception ex)
                            {
                                Console.WriteLine($"[WS] Error while broadcasting scoreboard for room={room}: {ex}");
                            }
                        }
                        else
                        {
                            var payload = new
                            {
                                type = "switch_progress",
                                user = user.Username,
                                text = $"{user.Username} je pritisnuo dugme",
                                isFirstSwitcher = isFirstSwitcher,
                                firstIsCorrect = firstIsCorrect
                            };
                            await _roomService.BroadcastToRoomAsync(room, payload);
                        }
                    }
                    else if (type == "score")
                    {
                        var room = root.GetProperty("room").GetString() ?? "default";
                        try
                        {
                            RoomUserDto user = null;
                            if (root.TryGetProperty("user", out var uEl))
                            {
                                user = JsonSerializer.Deserialize<RoomUserDto>(uEl.GetRawText(), jsonOptions);
                            }

                            decimal score = 0;
                            double percentage = 0;
                            bool isCorrect = false;
                            int? questionId = null;
                            int? attemptId = null;

                            if (root.TryGetProperty("score", out var sEl) && sEl.ValueKind != JsonValueKind.Null)
                                score = sEl.GetDecimal();
                            if (root.TryGetProperty("percentage", out var pEl) && pEl.ValueKind != JsonValueKind.Null)
                                percentage = pEl.GetDouble();
                            if (root.TryGetProperty("isCorrect", out var cEl) && cEl.ValueKind == JsonValueKind.True)
                                isCorrect = true;
                            if (root.TryGetProperty("questionId", out var qEl) && qEl.ValueKind == JsonValueKind.Number && qEl.TryGetInt32(out var qv))
                                questionId = qv;
                            if (root.TryGetProperty("attemptId", out var aEl) && aEl.ValueKind == JsonValueKind.Number && aEl.TryGetInt32(out var av))
                                attemptId = av;

                            // UPADLJIVO: log score payload details
                            try
                            {
                                Console.WriteLine($"[WS] SCORE received socketHash={socket.GetHashCode()} room={room} user={(user != null ? user.Id.ToString() : "(null)")} isCorrect={isCorrect} questionId={(questionId?.ToString() ?? "(null)")} attemptId={(attemptId?.ToString() ?? "(null)")} score={score} percentage={percentage} raw={msgRaw}");
                            }
                            catch (Exception ex)
                            {
                                Console.WriteLine("[WS] Failed to log SCORE payload: " + ex);
                            }

                            // DO NOT rebroadcast client-provided score as authoritative.
                            var ack = new
                            {
                                type = "score_ack",
                                attemptId,
                                questionId
                            };
                            await SendJsonAsync(socket, ack);

                            // If correct, call server-side ProcessAnswerAsync to ensure authoritative award/recompute.
                            if (isCorrect)
                            {
                                try
                                {
                                    await _roomService.ProcessAnswerAsync(room, socket, user, questionId, attemptId);
                                }
                                catch (Exception ex)
                                {
                                    Console.WriteLine("[WS] ProcessAnswerAsync error: " + ex);
                                }
                            }
                        }
                        catch (Exception ex)
                        {
                            Console.WriteLine("[WS] score handling error: " + ex.Message);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine("[WS] Exception in HandleSocketAsync: " + ex);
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
