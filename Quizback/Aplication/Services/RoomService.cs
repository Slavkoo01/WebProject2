using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Quizback.Aplication.DTOs.Multiplayer;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Domain.Entities.Multiplayer;
using Quizback.Domain.Entities.Quiz;
using Quizback.Infrastructure.AppDbContext;

namespace Quizback.Aplication.Services
{
    public class RoomService : IRoomService
    {
        public sealed class ScoreEntry
        {
            public int UserId { get; init; }
            public decimal Score { get; set; }
            public int Correct { get; set; }
        }

        public class RoomState
        {
            public ConcurrentDictionary<WebSocket, RoomUserDto> Users { get; } = new();
            public HashSet<WebSocket> SwitchedSockets { get; } = new();

            public readonly object LockObj = new();

            // in-memory scoreboard per user
            public Dictionary<int, ScoreEntry> Scores { get; } = new();

            // stable mapping: userId -> “current” attemptId to flush into
            public Dictionary<int, int> AttemptIdByUser { get; } = new();

            // first-switching, fastest flags etc...
            public HashSet<(int QuestionId, int AttemptId)> FirstSwitchers = new();
            public int? CurrentQuestionId { get; set; }

            public int? FastestAwardedForQuestionId { get; set; }
            public string? FastestUserId { get; set; }

            public WebSocket? FirstSwitcherSocket { get; set; }
            public string? FirstSwitcherUserId { get; set; }
            public DateTime? FirstSwitchTimeUtc { get; set; }
        }

        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ConcurrentDictionary<string, RoomState> _rooms = new();

        public RoomService(IServiceScopeFactory scopeFactory)
        {
            _scopeFactory = scopeFactory;
        }

        // -------------------- Score flush helpers --------------------

        public async Task FlushScoresToDbAsync(string room)
        {
            if (!_rooms.TryGetValue(room, out var state)) return;

            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            List<(int userId, decimal score, int correct, int attemptId)> rows;

            lock (state.LockObj)
            {
                rows = state.Scores
                    .Select(kv =>
                    {
                        var userId = kv.Key;
                        var se = kv.Value;
                        state.AttemptIdByUser.TryGetValue(userId, out var attemptId);
                        return (userId, se.Score, se.Correct, attemptId);
                    })
                    .Where(x => x.attemptId != 0)
                    .ToList();
            }

            foreach (var row in rows)
            {
                await db.Database.ExecuteSqlInterpolatedAsync($@"
                    UPDATE public.""QuizAttempts"" AS a
                    SET ""Score"" = {row.score},
                        ""CorrectAnswers"" = {row.correct},
                        ""Percentage"" = CASE
                            WHEN a.""TotalQuestions"" > 0
                            THEN ({row.score} / a.""TotalQuestions"") * 100.0
                            ELSE 0
                        END
                    WHERE a.""Id"" = {row.attemptId};
                ");
            }
        }

        public async Task FlushUserScoreToDbAsync(string room, int userId)
        {
            // If the room isn't active, nothing to do.
            if (!_rooms.TryGetValue(room, out var state)) return;

            // Pull current in-memory score + attempt mapping
            decimal score;
            int correct;
            int? attemptId = null;

            lock (state.LockObj)
            {
                if (state.Scores.TryGetValue(userId, out var se))
                {
                    score = se.Score;
                    correct = se.Correct;
                }
                else
                {
                    // no entry => nothing to flush
                    return;
                }

                if (state.AttemptIdByUser.TryGetValue(userId, out var aid) && aid != 0)
                    attemptId = aid;
            }

            // If we still don't know attemptId, try to resolve from DB
            if (attemptId == null)
            {
                var resolved = await ResolveAttemptIdAsync(userId);
                if (resolved == null) return;
                attemptId = resolved.Value;

                lock (state.LockObj)
                {
                    state.AttemptIdByUser[userId] = attemptId.Value;
                }
            }

            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            // Persist the in-memory scoreboard values to QuizAttempts.
            // Percentage = (Score / TotalQuestions) * 100
            await db.Database.ExecuteSqlInterpolatedAsync($@"
        UPDATE public.""QuizAttempts"" AS a
        SET ""Score"" = {score},
            ""CorrectAnswers"" = {correct},
            ""Percentage"" = CASE
                WHEN a.""TotalQuestions"" > 0
                THEN ({score} / a.""TotalQuestions"") * 100.0
                ELSE 0
            END
        WHERE a.""Id"" = {attemptId};
    ");
        }

        public Task ResetRoomScoresAsync(string room)
        {
            if (_rooms.TryGetValue(room, out var state))
            {
                lock (state.LockObj)
                {
                    state.Scores.Clear();
                    state.AttemptIdByUser.Clear();
                    state.FirstSwitchers.Clear();
                    state.FastestAwardedForQuestionId = null;
                    state.FastestUserId = null;
                }
            }
            return Task.CompletedTask;
        }

        // -------------------- Interface methods & helpers --------------------

        public Task<bool> TrySetFirstSwitcherAsync(string room, int questionId, int attemptId)
        {
            if (!_rooms.TryGetValue(room, out var state)) return Task.FromResult(false);

            lock (state.LockObj)
            {
                var key = (QuestionId: questionId, AttemptId: attemptId);
                if (state.FirstSwitchers.Contains(key))
                    return Task.FromResult(false);

                state.FirstSwitchers.Add(key);
                return Task.FromResult(true);
            }
        }

        public async Task<int?> ResolveAttemptIdAsync(int userId)
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            return await db.QuizAttempts
                .Where(a => a.UserId == userId && !a.IsCompleted)
                .OrderByDescending(a => a.StartTime)
                .Select(a => (int?)a.Id)
                .FirstOrDefaultAsync();
        }

        public async Task JoinAsync(string room, WebSocket socket, RoomUserDto user)
        {
            var state = _rooms.GetOrAdd(room, _ => new RoomState());
            state.Users[socket] = user;

            // ensure scoreboard + attempt mapping
            lock (state.LockObj)
            {
                if (!state.Scores.ContainsKey(user.Id))
                    state.Scores[user.Id] = new ScoreEntry { UserId = user.Id, Score = 0, Correct = 0 };
            }

            var attemptId = await ResolveAttemptIdAsync(user.Id);
            lock (state.LockObj)
            {
                if (attemptId.HasValue)
                    state.AttemptIdByUser[user.Id] = attemptId.Value;
            }

            await BroadcastToRoomAsync(room, new { type = "user_joined", user });
            var allUsers = state.Users.Values.ToList();
            await BroadcastToRoomAsync(room, new { type = "room_users", users = allUsers });
        }

        public async Task LeaveAsync(WebSocket socket)
        {
            foreach (var kv in _rooms)
            {
                var roomName = kv.Key;
                var state = kv.Value;
                if (state.Users.TryRemove(socket, out var removedUser))
                {
                    lock (state.SwitchedSockets)
                    {
                        state.SwitchedSockets.Remove(socket);
                    }
                    lock (state.LockObj)
                    {
                        if (state.FirstSwitcherSocket == socket)
                        {
                            state.FirstSwitcherSocket = null;
                            state.FirstSwitcherUserId = null;
                            state.FirstSwitchTimeUtc = null;
                        }
                    }

                    try
                    {
                        Console.WriteLine($"[RoomService] LEAVE socketHash={socket.GetHashCode()} user={removedUser.Username}({removedUser.Id}) room={roomName} time={DateTime.UtcNow:O}");
                    }
                    catch { }

                    await BroadcastToRoomAsync(roomName, new { type = "user_left", user = removedUser });

                    var allUsers = state.Users.Values.ToList();
                    await BroadcastToRoomAsync(roomName, new { type = "room_users", users = allUsers });

                    if (state.Users.IsEmpty)
                    {
                        _rooms.TryRemove(roomName, out _);
                    }

                    return;
                }
            }
        }

        public async Task BroadcastToRoomAsync(string room, object payload)
        {
            if (!_rooms.TryGetValue(room, out var state)) return;

            var options = new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
            string json;
            try
            {
                json = JsonSerializer.Serialize(payload, options);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[RoomService] Failed to serialize payload for broadcast: {ex}");
                return;
            }

            try
            {
                Console.WriteLine($"[RoomService] BROADCAST to room={room}: {json}");
            }
            catch { }

            var buffer = Encoding.UTF8.GetBytes(json);
            var seg = new ArraySegment<byte>(buffer);

            var deadSockets = new List<WebSocket>();

            foreach (var socket in state.Users.Keys)
            {
                try
                {
                    if (socket.State == WebSocketState.Open)
                    {
                        await socket.SendAsync(seg, WebSocketMessageType.Text, true, CancellationToken.None);
                    }
                    else
                    {
                        deadSockets.Add(socket);
                    }
                }
                catch
                {
                    deadSockets.Add(socket);
                }
            }

            foreach (var dead in deadSockets)
            {
                state.Users.TryRemove(dead, out _);
                lock (state.SwitchedSockets) { state.SwitchedSockets.Remove(dead); }
                lock (state.LockObj)
                {
                    if (state.FirstSwitcherSocket == dead)
                    {
                        state.FirstSwitcherSocket = null;
                        state.FirstSwitcherUserId = null;
                        state.FirstSwitchTimeUtc = null;
                    }
                }
            }
        }

        public Task MarkSwitchAsync(string room, WebSocket socket)
        {
            var state = _rooms.GetOrAdd(room, _ => new RoomState());
            lock (state.SwitchedSockets)
            {
                state.SwitchedSockets.Add(socket);
                Console.WriteLine($"[RoomService] MarkSwitch: room={room} switchedCount={state.SwitchedSockets.Count}");
            }
            return Task.CompletedTask;
        }

        public Task<bool> AllSwitchedAsync(string room)
        {
            if (!_rooms.TryGetValue(room, out var state)) return Task.FromResult(false);

            lock (state.SwitchedSockets)
            {
                var totalSockets = state.Users.Keys.Count;
                var switchedCount = state.SwitchedSockets.Count;
                Console.WriteLine($"[RoomService] AllSwitched: room={room} total={totalSockets} switched={switchedCount}");

                if (totalSockets == 0) return Task.FromResult(false);
                var all = state.Users.Keys.All(s => state.SwitchedSockets.Contains(s));
                return Task.FromResult(all);
            }
        }

        public Task ResetSwitchAsync(string room)
        {
            if (_rooms.TryGetValue(room, out var state))
            {
                lock (state.SwitchedSockets)
                {
                    state.SwitchedSockets.Clear();
                }
                lock (state.LockObj)
                {
                    state.FirstSwitcherSocket = null;
                    state.FirstSwitcherUserId = null;
                    state.FirstSwitchTimeUtc = null;
                }
            }
            return Task.CompletedTask;
        }

        public Task ResetFastestForRoomAsync(string room)
        {
            if (_rooms.TryGetValue(room, out var state))
            {
                lock (state.LockObj)
                {
                    state.FastestAwardedForQuestionId = null;
                    state.FastestUserId = null;
                }

                return BroadcastToRoomAsync(room, new { type = "fastest_reset", text = "Fastest indikator resetovan" });
            }

            return Task.CompletedTask;
        }

        public Task<bool> TrySetFirstSwitcherAsync(string room, WebSocket socket)
        {
            if (!_rooms.TryGetValue(room, out var state)) return Task.FromResult(false);
            if (!state.Users.TryGetValue(socket, out var roomUser)) return Task.FromResult(false);

            lock (state.LockObj)
            {
                if (state.FirstSwitcherSocket == null)
                {
                    state.FirstSwitcherSocket = socket;
                    state.FirstSwitcherUserId = roomUser.Id.ToString();
                    state.FirstSwitchTimeUtc = DateTime.UtcNow;
                    Console.WriteLine($"[RoomService] First switcher in room={room} is {roomUser.Username} (id={roomUser.Id}) at {state.FirstSwitchTimeUtc}");
                    return Task.FromResult(true);
                }
                else
                {
                    return Task.FromResult(false);
                }
            }
        }

        // -------------------- The big one: ProcessAnswerAsync --------------------

        public async Task<bool> ProcessAnswerAsync(
    string room,
    WebSocket socket,
    RoomUserDto user,
    int? questionId = null,
    int? attemptId = null)
        {
            // --- guards & context ---
            if (!_rooms.TryGetValue(room, out var state)) return false;
            if (!state.Users.TryGetValue(socket, out var _)) return false;
            if (user == null) return false;

            if (questionId == null) questionId = state.CurrentQuestionId;
            if (questionId == null)
            {
                Console.WriteLine($"[RoomService] ProcessAnswerAsync: no questionId for user {user.Username}({user.Id}) room={room}");
                return false;
            }

            var qid = questionId.Value;
            var userId = user.Id;

            bool wasCorrect = false;
            int awardedRows = 0;
            int? resolvedAttemptId = attemptId;

            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            Console.WriteLine($"[RoomService] ProcessAnswerAsync START room={room} q={qid} attempt={(attemptId?.ToString() ?? "(null)")} user={user.Username}({userId}) time={DateTime.UtcNow:O}");

            // --- 1) Resolve attempt & correctness (non-throwing) ---
            try
            {
                if (resolvedAttemptId == null)
                {
                    var attemptModel = await db.QuizAttempts
                        .Where(a => a.UserId == userId && !a.IsCompleted)
                        .OrderByDescending(a => a.StartTime)
                        .FirstOrDefaultAsync();

                    if (attemptModel != null)
                        resolvedAttemptId = attemptModel.Id;
                }

                if (resolvedAttemptId != null)
                {
                    var ans = await db.AttemptAnswers
                        .FirstOrDefaultAsync(x => x.AttemptId == resolvedAttemptId.Value && x.QuestionId == qid);

                    if (ans != null)
                    {
                        wasCorrect = ans.IsCorrect;
                        Console.WriteLine($"[RoomService] Answer id={ans.Id} attempt={ans.AttemptId} correct={ans.IsCorrect} fastest={ans.IsFastest} points={ans.PointsAwarded}");
                    }

                    // remember attempt mapping for flush-at-finish
                    lock (state.LockObj)
                    {
                        state.AttemptIdByUser[userId] = resolvedAttemptId.Value;
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[RoomService] Exception resolving attempt/correctness: {ex}");
            }

            // --- 2) If correct, try to award 'fastest' exactly once per question (room-level lock) ---
            if (wasCorrect)
            {
                bool fastestAlreadyAwarded;
                lock (state.LockObj)
                {
                    fastestAlreadyAwarded = (state.FastestAwardedForQuestionId == qid);
                }

                if (!fastestAlreadyAwarded)
                {
                    const int maxAttempts = 6;
                    var delayMs = 5;

                    for (int i = 0; i < maxAttempts; i++)
                    {
                        try
                        {
                            using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);

                            if (resolvedAttemptId != null)
                            {
                                var aid = resolvedAttemptId.Value;
                                awardedRows = await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE public.""AttemptAnswers"" AS aa
SET ""IsFastest"" = TRUE,
    ""PointsAwarded"" = (CASE WHEN aa.""IsCorrect"" THEN 1 ELSE 0 END) + 1
WHERE aa.""AttemptId"" = {aid}
  AND aa.""QuestionId"" = {qid}
  AND aa.""IsCorrect"" = TRUE
  AND aa.""IsFastest"" = FALSE;");
                            }
                            else
                            {
                                // Fallback by userId (rarer path)
                                awardedRows = await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE public.""AttemptAnswers"" AS aa
SET ""IsFastest"" = TRUE,
    ""PointsAwarded"" = (CASE WHEN aa.""IsCorrect"" THEN 1 ELSE 0 END) + 1
FROM public.""QuizAttempts"" AS a
WHERE a.""Id"" = aa.""AttemptId""
  AND a.""UserId"" = {userId}
  AND aa.""QuestionId"" = {qid}
  AND aa.""IsCorrect"" = TRUE
  AND aa.""IsFastest"" = FALSE;");
                            }

                            if (awardedRows > 0)
                            {
                                await tx.CommitAsync();

                                // Mark in memory so nobody else in this room can get fastest for this question.
                                lock (state.LockObj)
                                {
                                    state.FastestAwardedForQuestionId = qid;
                                    state.FastestUserId = userId.ToString();
                                }
                                break;
                            }

                            await tx.RollbackAsync();
                            await Task.Delay(delayMs);
                            delayMs = Math.Min(delayMs * 2, 1000);
                        }
                        catch (Exception ex)
                        {
                            Console.WriteLine($"[RoomService] fastest award attempt failed (try {i + 1}): {ex.Message}");
                            awardedRows = 0;
                            await Task.Delay(Math.Min(200 * (i + 1), 1000));
                        }
                    }
                }
                else
                {
                    // Someone already got fastest for this question in this room.
                    awardedRows = 0;
                }
            }

            var awarded = awardedRows > 0;
            Console.WriteLine($"[RoomService] Fastest UPDATE rows={awardedRows} q={qid} user={user.Username}({userId}) attempt={(resolvedAttemptId?.ToString() ?? "(null)")} awarded={awarded}");

            // --- 3) Recompute PointsAwarded for (attempt, question) to keep row consistent ---
            try
            {
                if (resolvedAttemptId != null)
                {
                    await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE public.""AttemptAnswers"" AS aa
SET ""PointsAwarded"" =
    (CASE WHEN aa.""IsCorrect"" THEN 1 ELSE 0 END) +
    (CASE WHEN aa.""IsFastest"" THEN 1 ELSE 0 END)
WHERE aa.""AttemptId"" = {resolvedAttemptId}
  AND aa.""QuestionId"" = {qid};");
                }
                else
                {
                    await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE public.""AttemptAnswers"" AS aa
SET ""PointsAwarded"" =
    (CASE WHEN aa.""IsCorrect"" THEN 1 ELSE 0 END) +
    (CASE WHEN aa.""IsFastest"" THEN 1 ELSE 0 END)
FROM public.""QuizAttempts"" AS a
WHERE a.""Id"" = aa.""AttemptId""
  AND a.""UserId"" = {userId}
  AND aa.""QuestionId"" = {qid};");
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[RoomService] Recompute PointsAwarded failed: {ex}");
            }

            // --- 4) Update in-memory scoreboard (single source of truth during play) ---
            decimal memScore;
            int memCorrect;
            lock (state.LockObj)
            {
                if (!state.Scores.TryGetValue(userId, out var se))
                {
                    se = new RoomService.ScoreEntry { UserId = userId, Score = 0, Correct = 0 };
                    state.Scores[userId] = se;
                }

                if (wasCorrect) { se.Correct += 1; se.Score += 1; } // base point
                if (awarded) { se.Score += 1; }                     // fastest bonus

                memScore = se.Score;
                memCorrect = se.Correct;
            }

            // --- 5) Persist attempt totals in DB via aggregation (authoritative) ---
            if (resolvedAttemptId != null)
            {
                var aid = resolvedAttemptId.Value;
                try
                {
                    await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE public.""QuizAttempts"" AS a
SET ""Score"" = COALESCE(sub.total_points, 0),
    ""CorrectAnswers"" = COALESCE(sub.correct_cnt, 0),
    ""Percentage"" = CASE
        WHEN a.""TotalQuestions"" > 0
        THEN (COALESCE(sub.total_points, 0) / a.""TotalQuestions"") * 100.0
        ELSE 0
    END
FROM (
    SELECT ""AttemptId"",
           SUM(""PointsAwarded"")::numeric AS total_points,
           SUM(CASE WHEN ""IsCorrect"" THEN 1 ELSE 0 END)::int AS correct_cnt
    FROM public.""AttemptAnswers""
    WHERE ""AttemptId"" = {aid}
    GROUP BY ""AttemptId""
) AS sub
WHERE a.""Id"" = sub.""AttemptId"";");
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"[RoomService] Aggregate UPDATE of QuizAttempt failed: {ex}");
                }
            }

            // --- 6) Broadcast updates ---
            var payload = new
            {
                type = "score_update",
                user = new { id = userId, username = user.Username },
                score = memScore,
                // percentage is exact in DB; clients will be kept in sync via scoreboard_update
                percentage = 0.0,
                questionId = qid,
                attemptId = resolvedAttemptId
            };
            await BroadcastToRoomAsync(room, payload);

            if (awarded)
            {
                var awardPayload = new
                {
                    type = "fastest_awarded",
                    user = new { id = userId, username = user.Username },
                    points = 1,
                    questionId = qid
                };
                await BroadcastToRoomAsync(room, awardPayload);
            }

            // Also broadcast a fresh scoreboard snapshot
            try
            {
                await BroadcastScoreboardForRoomAsync(room);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[RoomService] Failed to broadcast scoreboard: {ex}");
            }

            return wasCorrect;
        }


        public async Task<bool> MarkSwitchAndMaybeAwardFastestAsync(string room, WebSocket socket, int? questionId = null, int? attemptId = null)
        {
            if (!_rooms.TryGetValue(room, out var state)) return false;
            if (!state.Users.TryGetValue(socket, out var roomUser)) return false;
            var user = roomUser;
            if (user == null) return false;

            if (questionId == null) questionId = state.CurrentQuestionId;
            if (questionId == null) return false;

            var wasCorrect = await ProcessAnswerAsync(room, socket, user, questionId, attemptId);
            return wasCorrect;
        }

        public async Task BroadcastScoreboardForRoomAsync(string room)
        {
            if (!_rooms.TryGetValue(room, out var state)) return;

            var userIds = state.Users.Values.Select(u => u.Id).Distinct().ToList();
            if (!userIds.Any()) return;

            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

                var attempts = await db.QuizAttempts
                    .Where(a => userIds.Contains(a.UserId))
                    .Include(a => a.AttemptAnswers)
                    .ToListAsync();

                var latestPerUser = attempts
                    .GroupBy(a => a.UserId)
                    .Select(g => g
                        .OrderByDescending(a => a.StartTime != default ? a.StartTime : a.CreatedAt)
                        .First())
                    .ToList();

                var usernameMap = state.Users.Values.ToDictionary(u => u.Id, u => u.Username ?? string.Empty);

                var scoreboard = latestPerUser
                    .Select(a =>
                    {
                        var score = a.AttemptAnswers?.Sum(x => x.PointsAwarded) ?? 0m;
                        var percentage = a.TotalQuestions > 0 ? (double)score / a.TotalQuestions * 100.0 : 0.0;
                        var username = usernameMap.ContainsKey(a.UserId) ? usernameMap[a.UserId] : (a.User != null ? a.User.Username : string.Empty);
                        return new
                        {
                            userId = a.UserId,
                            username,
                            attemptId = a.Id,
                            score,
                            percentage,
                            isCompleted = a.IsCompleted
                        };
                    })
                    .OrderByDescending(x => x.score)
                    .ThenBy(x => x.attemptId)
                    .ToList();

                var payload = new
                {
                    type = "scoreboard_update",
                    scoreboard
                };

                try
                {
                    var json = JsonSerializer.Serialize(payload, new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
                    Console.WriteLine($"[RoomService] Broadcasting scoreboard for room={room}: {json}");
                }
                catch { }

                await BroadcastToRoomAsync(room, payload);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[RoomService] Exception in BroadcastScoreboardForRoomAsync for room={room}: {ex}");
            }
        }

        // -------------------- CRUD for rooms --------------------

        public async Task<RoomResponse> CreateAsync(CreateRoomRequest dto, int? performingUserId = null)
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var model = new Room
            {
                Name = dto.Name,
                QuizId = dto.QuizId,
                QuizTitle = dto.QuizTitle,
                StartAt = dto.StartAt,
                CreatedAt = DateTime.UtcNow
            };

            db.Rooms.Add(model);

            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                throw;
            }

            return new RoomResponse
            {
                Id = model.Id,
                Name = model.Name,
                QuizId = model.QuizId,
                QuizTitle = model.QuizTitle,
                StartAt = model.StartAt,
                CreatedAt = model.CreatedAt
            };
        }

        public async Task<RoomResponse?> GetByIdAsync(int id)
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var model = await db.Rooms.FindAsync(id);
            if (model == null) return null;

            return new RoomResponse
            {
                Id = model.Id,
                Name = model.Name,
                QuizId = model.QuizId,
                QuizTitle = model.QuizTitle,
                StartAt = model.StartAt,
                CreatedAt = model.CreatedAt
            };
        }

        public async Task<IReadOnlyList<RoomResponse>> GetAllAsync()
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var list = await db.Rooms
                .Select(model => new RoomResponse
                {
                    Id = model.Id,
                    Name = model.Name,
                    QuizId = model.QuizId,
                    QuizTitle = model.QuizTitle,
                    StartAt = model.StartAt,
                    CreatedAt = model.CreatedAt
                })
                .ToListAsync();

            return list.AsReadOnly();
        }

        // -------------------- Finished-state tracking --------------------

        private readonly ConcurrentDictionary<string, HashSet<WebSocket>> _finishedSockets = new();

        public Task MarkFinishedAsync(string room, WebSocket socket)
        {
            var finishedSet = _finishedSockets.GetOrAdd(room, _ => new HashSet<WebSocket>());
            lock (finishedSet)
            {
                finishedSet.Add(socket);
                Console.WriteLine($"[RoomService] MarkFinished: room={room} finishedCount={finishedSet.Count}");
            }
            return Task.CompletedTask;
        }

        public Task<bool> AllFinishedAsync(string room)
        {
            if (!_rooms.TryGetValue(room, out var state)) return Task.FromResult(false);
            var finishedSet = _finishedSockets.GetOrAdd(room, _ => new HashSet<WebSocket>());
            lock (finishedSet)
            {
                var all = state.Users.Keys.All(s => finishedSet.Contains(s));
                Console.WriteLine($"[RoomService] AllFinished: room={room} allFinished={all}");
                return Task.FromResult(all);
            }
        }

        public Task ResetFinishedAsync(string room)
        {
            _finishedSockets.TryRemove(room, out _);
            return Task.CompletedTask;
        }
    }
}
