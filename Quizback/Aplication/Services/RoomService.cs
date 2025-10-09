using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Quizback.Aplication.DTOs.Multiplayer;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Domain.Entities.Quiz;
using Quizback.Infrastructure.AppDbContext;
using System.Collections.Concurrent;
using System.Drawing;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;

namespace Quizback.Aplication.Services
{
    public class RoomService : IRoomService
    {
        private readonly IServiceScopeFactory _scopeFactory;

        private sealed class PlayerState
        {
            public RoomUserDto User { get; set; } = new();
            public WebSocket? Socket { get; set; }
            public bool Connected { get; set; }
            public bool LobbyReady { get; set; }
            public bool ReadyNext { get; set; }
            public int Score { get; set; }
            public HashSet<int> CorrectQuestions { get; } = new();
            public int AttemptId { get; set; } = 0;
            // TIMER (per-player)
            public int RemainingSeconds { get; set; } = 0;   // mutable remaining time
            public bool TimerRunning { get; set; } = false;  // running vs paused
            public DateTime? LastResumedUtc { get; set; } = null; // when last resumed

        }

        private sealed class RoomState
        {
            public int ExpectedPlayers { get; set; } = 2;

            public ConcurrentDictionary<int, PlayerState> Players { get; } = new(); // key = userId

            public bool Started { get; set; } = false;
            public DateTime? StartedAtUtc { get; set; } = null;
            public int? QuizId { get; set; }
            public int TotalQuestions { get; set; } = 0;
            public int CurrentIndex { get; set; } = 0;
            public int? CurrentQuestionId { get; set; }

            public List<AttemptAnswer> Answers { get; } = new();
            public Dictionary<int, int> FirstCorrectByQuestion { get; } = new(); // questionId -> userId

            // TIMER (room-level)
            public System.Threading.Timer? Ticker { get; set; } = null;  // 1Hz heartbeat
            public bool Finishing { get; set; } = false;                 // guard FinishAsync reentry

            public object LockObj { get; } = new();
        }

        private readonly ConcurrentDictionary<string, RoomState> _rooms = new();

        public RoomService(IServiceScopeFactory scopeFactory)
        {
            _scopeFactory = scopeFactory;
        }

        // ---------------- Presence / Join with snapshot ----------------
        public async Task JoinAsync(string room, WebSocket socket, RoomUserDto user, int expectedPlayers = 2)
        {
            if (user == null || user.Id == 0) user = new RoomUserDto { Id = 0, Username = "Guest" };

            var st = _rooms.GetOrAdd(room, _ => new RoomState { ExpectedPlayers = Math.Max(2, expectedPlayers) });

            // upsert player by userId (replace old socket on reconnect)
            var ps = st.Players.GetOrAdd(user.Id, _ => new PlayerState { User = user });
            lock (st.LockObj)
            {
                ps.User = user;     // refresh username/email if changed
                ps.Socket = socket; // replace stale
                ps.Connected = true;
                // NOTE: we do NOT reset LobbyReady/ReadyNext/Score on reconnect
            }

            // broadcast roster for others
            await BroadcastRoomUsersAsync(room, st);

            // broadcast scoreboard for others
            await BroadcastScoreboardAsync(room, st);

            // send a snapshot to THIS socket so it resumes immediately
            await SendSnapshotToAsync(room, st, ps);
        }

        public async Task LeaveAsync(WebSocket socket)
        {
            foreach (var (room, st) in _rooms)
            {
                var found = st.Players.FirstOrDefault(kv => kv.Value.Socket == socket);
                if (found.Key != 0 || found.Value?.Socket == socket)
                {
                    lock (st.LockObj)
                    {
                        found.Value!.Connected = false;
                        found.Value.Socket = null;
                        // keep player entry and room state so they can reconnect later
                    }

                    await BroadcastRoomUsersAsync(room, st);

                    if (!st.Started)
                    {
                        await BroadcastToRoomAsync(room, new
                        {
                            type = "lobby_ready_update",
                            ready = st.Players.Count(p => p.Value.LobbyReady),
                            total = st.Players.Count,
                            expected = st.ExpectedPlayers
                        });
                    }

                    // DO NOT remove empty room here (we want persistence across disconnects)
                    return;
                }
            }
        }

        // ---------------- Lobby barrier ----------------
        public async Task MarkLobbyReadyAsync(string room, WebSocket socket)
        {
            if (!_rooms.TryGetValue(room, out var st)) return;
            var player = st.Players.FirstOrDefault(kv => kv.Value.Socket == socket).Value;
            if (player == null) return;

            lock (st.LockObj) player.LobbyReady = true;

            await BroadcastToRoomAsync(room, new
            {
                type = "lobby_ready_update",
                ready = st.Players.Count(p => p.Value.LobbyReady),
                total = st.Players.Count,
                expected = st.ExpectedPlayers
            });

            bool shouldStart;
            lock (st.LockObj)
            {
                shouldStart = !st.Started
                              && st.Players.Count == st.ExpectedPlayers
                              && st.Players.All(p => p.Value.LobbyReady);
            }

            if (shouldStart)
                await StartAsync(room, st);
        }

        private async Task StartAsync(string room, RoomState st)
        {
            var roomIdInt = ParseRoomId(room);
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var dbRoom = await db.Rooms.FirstOrDefaultAsync(r => r.Id == roomIdInt); // tracked
            if (dbRoom == null)
            {
                await BroadcastToRoomAsync(room, new { type = "error", message = "Room not found." });
                return;
            }

            st.QuizId = dbRoom.QuizId;
            st.TotalQuestions = await db.Questions.CountAsync(q => q.QuizId == st.QuizId);
            st.CurrentIndex = 0;
            st.Started = true;
            st.StartedAtUtc = DateTime.UtcNow;

            // mark occupied
            dbRoom.IsOcuppied = true;
            await db.SaveChangesAsync();

            // Ensure a QuizAttempt for each player and store its Id on PlayerState
            using (var tx = await db.Database.BeginTransactionAsync())
            {
                foreach (var (_, ps) in st.Players)
                {
                    // Safety: if reconnect/start was called twice, don't duplicate
                    if (ps.AttemptId > 0) continue;

                    var attempt = new QuizAttempt
                    {
                        UserId = ps.User.Id,
                        QuizId = st.QuizId!.Value,
                        StartTime = st.StartedAtUtc.Value,
                        TotalQuestions = st.TotalQuestions,
                        IsCompleted = false,
                        CreatedAt = DateTime.UtcNow
                    };

                    db.QuizAttempts.Add(attempt);
                    await db.SaveChangesAsync();          // gets attempt.Id
                    ps.AttemptId = attempt.Id;            // persist Id in PlayerState
                }

                await tx.CommitAsync();
            }

            /*Timer*/
            var quiz = await db.Quizzes.FirstOrDefaultAsync(q => q.Id == st.QuizId);
            var limitSeconds = (int)Math.Max(0, quiz?.TimeLimit.TotalSeconds ?? 0);

            // INIT timers
            lock (st.LockObj)
            {
                TimerInit(st, limitSeconds);
            }

            // start heartbeat
            TimerStartTicker(room, st);

            // include time limit in the 'start' event (handy for first render)
            await BroadcastToRoomAsync(room, new { type = "start", total = st.TotalQuestions, timeLimitSeconds = limitSeconds });

            // Send first question
            var q = await GetQuestionWithOptionsAsync(st.QuizId, st.CurrentIndex);
            if (q != null)
            {
                lock (st.LockObj) st.CurrentQuestionId = q.Id;

                await BroadcastToRoomAsync(room, new
                {
                    type = "question",
                    index = st.CurrentIndex,
                    total = st.TotalQuestions,
                    question = new
                    {
                        id = q.Id,
                        text = q.Text,
                        type = (int)q.Type,
                        options = q.AnswerOptions.Select(o => new { id = o.Id, text = o.Text })
                    }
                });
            }
        }



        // ---------------- Per-question next barrier ----------------
        public async Task HandleNextAsync(string room, WebSocket socket, int questionId, int[] selectedOptionIds, string? answerText)
        {
            if (!_rooms.TryGetValue(room, out var st)) return;
            var entry = st.Players.FirstOrDefault(kv => kv.Value.Socket == socket);
            if (entry.Key == 0 || entry.Value == null) return;

            var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var userId = entry.Key;
            var player = entry.Value;

            bool isCorrect = false;

            // grade
            var q = await db.Questions.Include(x => x.AnswerOptions).FirstOrDefaultAsync(x => x.Id == questionId);
            if (q != null)
                 isCorrect = Grade(q, selectedOptionIds ?? Array.Empty<int>(), answerText);

            bool gotFastest = false;
            bool allReady, hasNext;
            int toIndex;

            lock (st.LockObj)
            {
                // scoring
                if (isCorrect && player.CorrectQuestions.Add(questionId))
                {
                    player.Score += 1; // correct
                    if (!st.FirstCorrectByQuestion.ContainsKey(questionId))
                    {
                        st.FirstCorrectByQuestion[questionId] = userId;
                        player.Score += 1; // fastest bonus
                        gotFastest = true;
                    }
                }
                
                // mark this player ready to advance
                player.ReadyNext = true;
                // pause this player while they wait
                TimerOnNextPressed(st, player);
                // check readiness among connected players
                var active = st.Players.Values.Where(p => p.Connected).ToList();
                allReady = active.Count > 0 && active.All(p => p.ReadyNext);
                /*--------Persist AnswerAttempts------*/
                

                if (allReady)
                {
                    foreach (var p in st.Players.Values) p.ReadyNext = false;
                    st.CurrentIndex++;
                    st.CurrentQuestionId = null;
                    TimerOnAdvance(st);
                }

                hasNext = st.TotalQuestions > 0 && st.CurrentIndex < st.TotalQuestions;
                toIndex = st.CurrentIndex;
                var pointAwarded = 0;
                if (isCorrect) pointAwarded = 1;
                else if (isCorrect && gotFastest) pointAwarded = 2;
                var attempt = new AttemptAnswer
                {
                    AttemptId = player.AttemptId,
                    QuestionId = questionId,
                    AnswerOptionId = selectedOptionIds,
                    AnswerText = answerText,
                    IsCorrect = isCorrect,
                    PointsAwarded = pointAwarded,
                    AnsweredAt = DateTime.UtcNow,
                    IsFastest = gotFastest,
                };
                 st.Answers.Add(attempt);

            }

            

            // update scores for everyone
            await BroadcastScoreboardAsync(room, st);

            if (gotFastest)
            {
                await BroadcastToRoomAsync(room, new
                {
                    type = "fastest_awarded",
                    user = new { id = userId, username = player.User.Username },
                    questionId,
                    points = 1
                });
            }

            if (allReady)
            {
                if (hasNext)
                {
                    var next = await GetQuestionWithOptionsAsync(st.QuizId, toIndex);
                    if (next != null)
                    {
                        lock (st.LockObj) st.CurrentQuestionId = next.Id; 

                        await BroadcastToRoomAsync(room, new
                        {
                            type = "advance",
                            toIndex,
                            total = st.TotalQuestions,
                            question = new
                            {
                                id = next.Id,
                                text = next.Text,
                                type = (int)next.Type,
                                options = next.AnswerOptions.Select(o => new { id = o.Id, text = o.Text })
                            }
                        });
                    }
                }
                else
                {
                    await BroadcastToRoomAsync(room, new { type = "end_of_questions" });
                }
            }
            else
            {
                // tell THIS player he's waiting for others
                await SendToAsync(player.Socket, new { type = "waiting_other" });
            }
        }

        // ---------------- Finish & clear ----------------
        public async Task FinishAsync(string room)
        {


            if (!_rooms.TryGetValue(room, out var st)) return;
            TimerStop(st); 
            var attemptIds = new Dictionary<int, int>(); // userId -> attemptId

            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

                

                // (1) Write a QuizAttempt for each player
                if (st.QuizId.HasValue)
                {
                    foreach (var kv in st.Players)
                    {
                        var ps = kv.Value;
                        var uid = ps.User.Id;


                        var quizAttempt = await db.QuizAttempts.FirstOrDefaultAsync(r => r.Id == ps.AttemptId);

                        quizAttempt.UserId = uid;
                        quizAttempt.QuizId = st.QuizId.Value;
                        quizAttempt.StartTime = st.StartedAtUtc ?? DateTime.UtcNow;
                        quizAttempt.EndTime = DateTime.UtcNow;
                        quizAttempt.DurationSeconds = st.StartedAtUtc.HasValue
                            ? (int?)Math.Max(0, (int)(DateTime.UtcNow - st.StartedAtUtc.Value).TotalSeconds)
                            : null;
                        quizAttempt.TotalQuestions = st.TotalQuestions;
                        quizAttempt.CorrectAnswers = ps.CorrectQuestions.Count;
                        quizAttempt.Score = ps.Score;
                        quizAttempt.Percentage = st.TotalQuestions > 0 ? (double)ps.Score / st.TotalQuestions * 100.0 : 0.0;
                        quizAttempt.IsCompleted = true;
                        quizAttempt.CreatedAt = DateTime.UtcNow;
                        
                 
                        
                        await db.SaveChangesAsync(); 

                        attemptIds[uid] = quizAttempt.Id;
                    }
                    await db.AttemptAnswers.AddRangeAsync(st.Answers);
                    await db.SaveChangesAsync();
                }

                // (2) Mark room FREE again (so it can be listed in GetAll)
                var roomId = ParseRoomId(room);
                var dbRoom = await db.Rooms.FirstOrDefaultAsync(r => r.Id == roomId);
                if (dbRoom != null)
                {
                    dbRoom.IsOcuppied = false;
                    await db.SaveChangesAsync();
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[RoomService] Finish persist error: {ex}");
            }

            // (3) Tell each player their own attemptId, then clear room state
            foreach (var kv in st.Players)
            {
                var ps = kv.Value;
                var uid = ps.User.Id;
                var socket = ps.Socket;

                if (socket != null && socket.State == System.Net.WebSockets.WebSocketState.Open)
                {
                    var myAttemptId = attemptIds.TryGetValue(uid, out var aid) ? aid : 0;
                    await SendToAsync(socket, new { type = "finish", attemptId = myAttemptId });
                }
            }

            _rooms.TryRemove(room, out _); // wipe in-memory state after notifying clients
            
            
           
        }


        // ---------------- Snapshots & broadcasts ----------------
        private async Task SendSnapshotToAsync(string room, RoomState st, PlayerState forPlayer)
        {
            var users = st.Players.Values.Select(p => new
            {
                id = p.User.Id,
                username = p.User.Username,
                email = p.User.Email
            }).ToList();

            var board = st.Players.Values
                .Select(p => new { userId = p.User.Id, username = p.User.Username, score = p.Score })
                .OrderByDescending(x => x.score).ThenBy(x => x.userId).ToList();

            var started = st.Started;
            var atEnd = started && (st.CurrentIndex >= st.TotalQuestions) && st.TotalQuestions > 0;

            // current question if available
            object? qObj = null;
            if (started && !atEnd && st.CurrentQuestionId.HasValue)
            {
                var q = await GetQuestionWithOptionsAsync(st.QuizId, st.CurrentIndex);
                if (q != null)
                {
                    qObj = new
                    {
                        id = q.Id,
                        text = q.Text,
                        type = (int)q.Type,
                        options = q.AnswerOptions.Select(o => new { id = o.Id, text = o.Text })
                    };
                }
            }
            List<object> timers;
            int myRemaining;
            lock (st.LockObj)
            {
                timers = st.Players.Select(kv => new
                {
                    userId = kv.Key,
                    remaining = TimerRemainingNow(kv.Value)
                }).Cast<object>().ToList();

                myRemaining = TimerRemainingNow(forPlayer);
            }
            var payload = new
            {
                type = "room_snapshot",
                started,
                index = st.CurrentIndex,
                total = st.TotalQuestions,
                atEnd,
                users,
                scoreboard = board,
                lobby = new
                {
                    ready = st.Players.Count(p => p.Value.LobbyReady),
                    total = st.Players.Count,
                    expected = st.ExpectedPlayers
                },
                question = qObj,
                // waiting: if this player has pressed next but others haven't
                waiting = forPlayer.ReadyNext && st.Players.Values.Where(p => p.Connected).Any(p => !p.ReadyNext),
                timers,
                myRemaining
            };

            await SendToAsync(forPlayer.Socket, payload);
        }

        private Task BroadcastRoomUsersAsync(string room, RoomState st)
        {
            var users = st.Players.Values.Select(p => new
            {
                id = p.User.Id,
                username = p.User.Username,
                email = p.User.Email
            }).ToList();

            return BroadcastToRoomAsync(room, new { type = "room_users", users });
        }

        private Task BroadcastScoreboardAsync(string room, RoomState st)
        {
            var board = st.Players.Values
                .Select(p => new { userId = p.User.Id, username = p.User.Username, score = p.Score })
                .OrderByDescending(x => x.score).ThenBy(x => x.userId).ToList();

            return BroadcastToRoomAsync(room, new { type = "scoreboard_update", scoreboard = board });
        }

        public async Task BroadcastToRoomAsync(string room, object payload)
        {
            if (!_rooms.TryGetValue(room, out var st)) return;

            var json = JsonSerializer.Serialize(payload, new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
            var bytes = Encoding.UTF8.GetBytes(json);
            var seg = new ArraySegment<byte>(bytes);

            var toDisconnect = new List<PlayerState>();

            foreach (var p in st.Players.Values)
            {
                var s = p.Socket;
                if (s == null) continue;

                try
                {
                    if (s.State == WebSocketState.Open)
                        await s.SendAsync(seg, WebSocketMessageType.Text, true, CancellationToken.None);
                    else
                        toDisconnect.Add(p);
                }
                catch
                {
                    toDisconnect.Add(p);
                }
            }

            if (toDisconnect.Count > 0)
            {
                lock (st.LockObj)
                {
                    foreach (var p in toDisconnect)
                    {
                        p.Connected = false;
                        p.Socket = null;
                    }
                }
            }
        }

        private static Task SendToAsync(WebSocket? socket, object payload)
        {
            if (socket == null) return Task.CompletedTask;
            var json = JsonSerializer.Serialize(payload, new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
            var bytes = Encoding.UTF8.GetBytes(json);
            return socket.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None);
        }

        private async Task<Question?> GetQuestionWithOptionsAsync(int? quizId, int index)
        {
            if (quizId == null) return null;
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            return await db.Questions
                .Where(q => q.QuizId == quizId)
                .OrderBy(q => q.Id)                 // adapt if you have an explicit order
                .Skip(index)
                .Take(1)
                .Include(q => q.AnswerOptions)
                .FirstOrDefaultAsync();
        }

        private static bool Grade(Question q, int[] selected, string? answerText)
        {
            switch ((int)q.Type)
            {
                // single
                case 1:
                    if (selected == null || selected.Length != 1) return false;
                    return q.AnswerOptions.Any(o => o.Id == selected[0] && o.IsCorrect);
                // multiple
                case 2:
                    if (selected == null || selected.Length == 0) return false;
                    var correct = q.AnswerOptions.Where(o => o.IsCorrect).Select(o => o.Id).OrderBy(x => x).ToArray();
                    var sel = selected.Distinct().OrderBy(x => x).ToArray();
                    return correct.SequenceEqual(sel);
                // true/false (single)
                case 3:
                    if (selected == null || selected.Length != 1) return false;
                    return q.AnswerOptions.Any(o => o.Id == selected[0] && o.IsCorrect);
                // text
                case 4:
                default:
                    var a = (answerText ?? "").Trim();
                    if (string.IsNullOrEmpty(a)) return false;
                    return q.AnswerOptions 
                        .Where(o => o.IsCorrect || !string.IsNullOrWhiteSpace(o.CorrectAnswerText))
                        .Select(o => (o.CorrectAnswerText ?? o.Text ?? "").Trim())
                        .Any(s => !string.IsNullOrEmpty(s) && string.Equals(s, a, StringComparison.OrdinalIgnoreCase));
            }
        }

        private static int ParseRoomId(string room)
        {
            if (int.TryParse(room, out var id)) return id;
            var parts = room.Split('-', StringSplitOptions.RemoveEmptyEntries);
            return (parts.Length > 0 && int.TryParse(parts[^1], out var tail)) ? tail : 0;
        }
        // ---- TIMER HELPERS ----

        private static void TimerInit(RoomState st, int limitSeconds)
        {
            foreach (var ps in st.Players.Values)
            {
                ps.RemainingSeconds = limitSeconds;
                ps.TimerRunning = false;
                ps.LastResumedUtc = null;
            }
            if (limitSeconds > 0)
            {
                foreach (var ps in st.Players.Values)
                    TimerResume(ps);
            }
        }

        private static void TimerResume(PlayerState p)
        {
            if (p.RemainingSeconds <= 0 || p.TimerRunning) return;
            p.LastResumedUtc = DateTime.UtcNow;
            p.TimerRunning = true;
        }

        private static void TimerPause(PlayerState p)
        {
            if (!p.TimerRunning) return;

            if (p.LastResumedUtc.HasValue)
            {
                var elapsed = (int)Math.Floor((DateTime.UtcNow - p.LastResumedUtc.Value).TotalSeconds);
                if (elapsed > 0) p.RemainingSeconds = Math.Max(0, p.RemainingSeconds - elapsed);
            }
            p.LastResumedUtc = null;
            p.TimerRunning = false;
        }

        private static int TimerRemainingNow(PlayerState p)
        {
            if (!p.TimerRunning || !p.LastResumedUtc.HasValue) return p.RemainingSeconds;
            var elapsed = (int)Math.Floor((DateTime.UtcNow - p.LastResumedUtc.Value).TotalSeconds);
            return Math.Max(0, p.RemainingSeconds - Math.Max(0, elapsed));
        }

        private void TimerOnNextPressed(RoomState st, PlayerState player)
        {
            // caller holds lock
            TimerPause(player); // user that pressed Next pauses while waiting
        }

        private void TimerOnAdvance(RoomState st)
        {
            // caller holds lock: resume everybody (paused ones resume; running ones stay running)
            foreach (var ps in st.Players.Values)
                if (ps.RemainingSeconds > 0)
                    TimerResume(ps);
        }

        private void TimerStop(RoomState st)
        {
            st.Ticker?.Dispose();
            st.Ticker = null;

            foreach (var ps in st.Players.Values)
            {
                // finalize the accounting so RemainingSeconds matches what UI saw
                if (ps.TimerRunning && ps.LastResumedUtc.HasValue)
                {
                    var elapsed = (int)Math.Floor((DateTime.UtcNow - ps.LastResumedUtc.Value).TotalSeconds);
                    if (elapsed > 0) ps.RemainingSeconds = Math.Max(0, ps.RemainingSeconds - elapsed);
                }
                ps.LastResumedUtc = null;
                ps.TimerRunning = false;
            }
        }

        private void TimerStartTicker(string room, RoomState st)
        {
            // 1Hz, server-authoritative; do not capture DbContext here
            st.Ticker?.Dispose();
            st.Ticker = new System.Threading.Timer(async _ =>
            {
                try
                {
                    List<(int userId, int remaining)> snapshot;
                    bool someoneExpired = false;

                    lock (st.LockObj)
                    {
                        snapshot = st.Players.Select(kv =>
                        {
                            var ps = kv.Value;
                            var rem = TimerRemainingNow(ps);
                            if (rem <= 0 && ps.TimerRunning)
                            {
                                // clamp & stop this player's timer
                                ps.RemainingSeconds = 0;
                                ps.TimerRunning = false;
                                ps.LastResumedUtc = null;
                                someoneExpired = true;
                            }
                            return (kv.Key, rem);
                        }).ToList();
                    }

                    // lightweight broadcast for UIs
                    await BroadcastToRoomAsync(room, new
                    {
                        type = "timer_update",
                        players = snapshot.Select(x => new { userId = x.userId, remaining = x.remaining }).ToArray()
                    });

                    // auto-finish once if any player hits 0
                    if (someoneExpired && !st.Finishing)
                    {
                        st.Finishing = true;
                        await FinishAsync(room);
                    }
                }
                catch
                {
                    // swallow ticker exceptions; next tick will retry
                }
            }, null, dueTime: 1000, period: 1000);
        }

    }
}
