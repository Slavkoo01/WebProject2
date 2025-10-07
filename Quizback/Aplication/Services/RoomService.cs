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
        public class RoomState
        {
            public ConcurrentDictionary<WebSocket, RoomUserDto> Users { get; } = new();
            public HashSet<WebSocket> SwitchedSockets { get; } = new();

            public int? CurrentQuestionId { get; set; } = null;

            // Fastest-related state
            public int? FastestAwardedForQuestionId { get; set; } = null;
            public string? FastestUserId { get; set; } = null;

            // FIRST-SWITCHER
            public WebSocket? FirstSwitcherSocket { get; set; } = null;
            public string? FirstSwitcherUserId { get; set; } = null;
            public DateTime? FirstSwitchTimeUtc { get; set; } = null;

            // Lock object for compound ops
            public object LockObj { get; } = new();
        }

        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ConcurrentDictionary<string, RoomState> _rooms = new();

        public RoomService(IServiceScopeFactory scopeFactory)
        {
            _scopeFactory = scopeFactory;
        }

        public async Task JoinAsync(string room, WebSocket socket, RoomUserDto user)
        {
            var state = _rooms.GetOrAdd(room, _ => new RoomState());
            state.Users[socket] = user;

            try
            {
                Console.WriteLine($"!!!!! UPADLJIVO !!!!! [RoomService] JOIN socketHash={socket.GetHashCode()} user={user.Username}({user.Id}) room={room} time={DateTime.UtcNow:O}");
            }
            catch { }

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
                        Console.WriteLine($"!!!!! UPADLJIVO !!!!! [RoomService] LEAVE socketHash={socket.GetHashCode()} user={removedUser.Username}({removedUser.Id}) room={roomName} time={DateTime.UtcNow:O}");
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
                // Ako serializacija padne, loguj i abortiraj send
                Console.WriteLine($"[RoomService] Failed to serialize payload for broadcast: {ex}");
                return;
            }

            // DEBUG: loguj šta se šalje (privremeno)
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

        // -------------------
        // "Prebaci" metode (rade sa socket-ovima)
        // -------------------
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

        /// <summary>
        /// Resetuje fastest indikator za sobu (poziva se prilikom prelaska na sledece pitanje)
        /// </summary>
        public Task ResetFastestForRoomAsync(string room)
        {
            if (_rooms.TryGetValue(room, out var state))
            {
                lock (state.LockObj)
                {
                    state.FastestAwardedForQuestionId = null;
                    state.FastestUserId = null;
                }

                // obavesti klijente da resetuju indikator
                return BroadcastToRoomAsync(room, new { type = "fastest_reset", text = "Fastest indikator resetovan" });
            }

            return Task.CompletedTask;
        }

        /// <summary>
        /// Pokušaj da postaviš ovog socket-a kao FIRST switcher za trenutnu rundu.
        /// Vraća true ako si postavljen kao prvi, false ako već postoji prvi.
        /// </summary>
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

        /// <summary>
        /// Ovo je metoda koja se poziva kada dobijemo 'score' od klijenta i odgovor je tacan.
        /// Pokuša da atomično dodeli fastest bonus u bazi i nakon toga broadcastuje autoritativni score_update.
        /// Samo prvi uspešan poziv za dati questionId će promeniti DB.
        /// VRAĆA: true ako je korisnikov odgovor za taj question pravilno označen (IsCorrect = 1)
        /// </summary>
        public async Task<bool> ProcessAnswerAsync(string room, WebSocket socket, RoomUserDto user, int? questionId = null, int? attemptId = null)
        {
            if (!_rooms.TryGetValue(room, out var state)) return false;
            if (!state.Users.TryGetValue(socket, out var roomUser)) return false;
            if (user == null) return false;

            if (questionId == null) questionId = state.CurrentQuestionId;
            if (questionId == null)
            {
                Console.WriteLine($"[RoomService] ProcessAnswerAsync: no questionId available for user {user.Username} (id={user.Id}) in room {room}");
                return false;
            }

            var qid = questionId.Value;
            var userId = user.Id;

            bool wasCorrect = false;
            int awardedRows = 0;

            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            Console.WriteLine($"!!!!! UPADLJIVO !!!!! [RoomService] ProcessAnswerAsync START: room={room} questionId={qid} attemptId={(attemptId?.ToString() ?? "(null)")} user={user.Username}({userId}) socketHash={socket.GetHashCode()} time={DateTime.UtcNow:O}");

            int? resolvedAttemptId = attemptId;

            // 1) Find answer and correctness (non-throwing)
            try
            {
                if (attemptId != null)
                {
                    var ans = await db.AttemptAnswers.FirstOrDefaultAsync(x => x.AttemptId == attemptId.Value && x.QuestionId == qid);
                    if (ans != null)
                    {
                        wasCorrect = ans.IsCorrect;
                        Console.WriteLine($"[RoomService] Found AttemptAnswer id={ans.Id} attemptId={ans.AttemptId} isCorrect={ans.IsCorrect} isFastest={ans.IsFastest} points={ans.PointsAwarded}");
                    }
                }
                else
                {
                    var attemptModel = await db.QuizAttempts
                        .Where(a => a.UserId == userId && !a.IsCompleted)
                        .OrderByDescending(a => a.StartTime)
                        .FirstOrDefaultAsync();

                    if (attemptModel != null)
                    {
                        resolvedAttemptId = attemptModel.Id;
                        var ans = await db.AttemptAnswers.FirstOrDefaultAsync(x => x.AttemptId == attemptModel.Id && x.QuestionId == qid);
                        if (ans != null)
                        {
                            wasCorrect = ans.IsCorrect;
                            Console.WriteLine($"[RoomService] Found AttemptAnswer id={ans.Id} attemptId={ans.AttemptId} isCorrect={ans.IsCorrect} isFastest={ans.IsFastest} points={ans.PointsAwarded}");
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[RoomService] Exception while checking correctness: {ex}");
            }

            // 2) If correct -> attempt to award fastest (transactional)
            if (wasCorrect)
            {
                const int maxAttempts = 6;
                var delayMs = 5;

                for (int attempt = 0; attempt < maxAttempts; attempt++)
                {
                    try
                    {
                        using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);

                        if (resolvedAttemptId != null)
                        {
                            var aid = resolvedAttemptId.Value;
                            awardedRows = await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE ""AttemptAnswers"" AS aa
SET ""IsFastest"" = TRUE,
    ""PointsAwarded"" = (CASE WHEN aa.""IsCorrect"" THEN 1 ELSE 0 END) + 1
WHERE aa.""AttemptId"" = {aid}
  AND aa.""QuestionId"" = {qid}
  AND aa.""IsCorrect"" = TRUE
  AND aa.""IsFastest"" = FALSE;");
                        }
                        else
                        {
                            awardedRows = await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE ""AttemptAnswers"" AS aa
SET ""IsFastest"" = TRUE,
    ""PointsAwarded"" = (CASE WHEN aa.""IsCorrect"" THEN 1 ELSE 0 END) + 1
FROM ""QuizAttempts"" AS a
WHERE aa.""AttemptId"" = a.""Id""
  AND a.""UserId"" = {userId}
  AND aa.""QuestionId"" = {qid}
  AND aa.""IsCorrect"" = TRUE
  AND aa.""IsFastest"" = FALSE;");
                        }

                        if (awardedRows > 0)
                        {
                            await tx.CommitAsync();
                            break;
                        }
                        else
                        {
                            await tx.RollbackAsync();
                            await Task.Delay(delayMs);
                            delayMs = Math.Min(delayMs * 2, 1000);
                        }
                    }
                    catch
                    {
                        awardedRows = 0;
                        await Task.Delay(Math.Min(200 * (attempt + 1), 1000));
                    }
                }
            }

            var awarded = awardedRows > 0;
            Console.WriteLine($"[RoomService] ProcessAnswerAsync: fastest UPDATE rows={awardedRows} for question={qid} user={user.Username} (id={userId}) attemptId={(resolvedAttemptId?.ToString() ?? "(null)")}. awarded={awarded}");

            // 3) Recompute PointsAwarded for this question
            try
            {
                if (resolvedAttemptId != null)
                {
                    await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE ""AttemptAnswers"" AS aa
SET ""PointsAwarded"" =
    (CASE WHEN aa.""IsCorrect"" THEN 1 ELSE 0 END)
  + (CASE WHEN aa.""IsFastest"" THEN 1 ELSE 0 END)
WHERE aa.""AttemptId"" = {attemptId}
  AND aa.""QuestionId"" = {qid};");
                }
                else
                {
                    await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE ""AttemptAnswers"" AS aa
SET ""PointsAwarded"" =
    (CASE WHEN aa.""IsCorrect"" THEN 1 ELSE 0 END)
  + (CASE WHEN aa.""IsFastest"" THEN 1 ELSE 0 END)
FROM ""QuizAttempts"" AS a
WHERE aa.""AttemptId"" = a.""Id""
  AND a.""UserId"" = {userId}
  AND aa.""QuestionId"" = {qid};");
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[RoomService] Exception while recomputing PointsAwarded: {ex}");
            }

            // 4) Recompute totalPoints & percentage for attempt
            decimal totalPoints = 0m;
            double percentage = 0.0;

            QuizAttempt? attemptEntity = null;

            if (resolvedAttemptId != null)
            {
                attemptEntity = await db.QuizAttempts
                    .Include(a => a.AttemptAnswers)
                    .FirstOrDefaultAsync(a => a.Id == resolvedAttemptId.Value);
            }
            else
            {
                attemptEntity = await db.QuizAttempts
                    .Include(a => a.AttemptAnswers)
                    .Where(a => a.UserId == userId && !a.IsCompleted)
                    .OrderByDescending(a => a.StartTime)
                    .FirstOrDefaultAsync();
            }

            if (attemptEntity != null)
            {
                await db.Entry(attemptEntity).Collection(a => a.AttemptAnswers).LoadAsync();

                totalPoints = attemptEntity.AttemptAnswers.Sum(x => x.PointsAwarded);
                if (attemptEntity.TotalQuestions > 0)
                    percentage = (double)totalPoints / attemptEntity.TotalQuestions * 100.0;

                // --- SAVE authoritative values into DB ---
                attemptEntity.Score = totalPoints;
                attemptEntity.CorrectAnswers = attemptEntity.AttemptAnswers.Count(x => x.IsCorrect);
                attemptEntity.Percentage = percentage;

                await db.SaveChangesAsync();
                Console.WriteLine($"[RoomService] Persisted QuizAttempt.Id={attemptEntity.Id} Score={attemptEntity.Score} CorrectAnswers={attemptEntity.CorrectAnswers}");
            }

            // 5) Broadcast score_update
            var payload = new
            {
                type = "score_update",
                user = new { id = userId, username = user.Username },
                score = totalPoints,
                percentage,
                questionId = questionId,
                attemptId = resolvedAttemptId
            };

            await BroadcastToRoomAsync(room, payload);

            // 6) If fastest awarded, broadcast fastest_awarded
            if (awarded)
            {
                lock (state.LockObj)
                {
                    state.FastestAwardedForQuestionId = qid;
                    state.FastestUserId = userId.ToString();
                }

                var awardPayload = new
                {
                    type = "fastest_awarded",
                    user = new { id = userId, username = user.Username },
                    points = 1,
                    questionId = qid
                };
                await BroadcastToRoomAsync(room, awardPayload);
            }

            // 7) Broadcast updated scoreboard snapshot
            try
            {
                await BroadcastScoreboardForRoomAsync(room);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[RoomService] Failed to broadcast scoreboard for room={room}: {ex}");
            }

            return wasCorrect;
        }


        /// <summary>
        /// Original method used for awarding on switch; now returns whether this user's answer is correct.
        /// It reuses ProcessAnswerAsync which performs DB atomic award and broadcasts.
        /// </summary>
        public async Task<bool> MarkSwitchAndMaybeAwardFastestAsync(string room, WebSocket socket, int? questionId = null, int? attemptId = null)
        {
            if (!_rooms.TryGetValue(room, out var state)) return false;
            if (!state.Users.TryGetValue(socket, out var roomUser)) return false;
            var user = roomUser;
            if (user == null) return false;

            if (questionId == null) questionId = state.CurrentQuestionId;
            if (questionId == null) return false;

            // Reuse ProcessAnswerAsync which checks correctness and tries awarding atomically.
            var wasCorrect = await ProcessAnswerAsync(room, socket, user, questionId, attemptId);
            return wasCorrect;
        }

        // --- NEW: broadcast authoritative scoreboard snapshot for a room
        public async Task BroadcastScoreboardForRoomAsync(string room)
        {
            if (!_rooms.TryGetValue(room, out var state)) return;

            var userIds = state.Users.Values.Select(u => u.Id).Distinct().ToList();
            if (!userIds.Any()) return;

            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

                // učitaj sve pokušaje za te korisnike i odgovore (malo širi SELECT, pa grupujemo u memoriji)
                var attempts = await db.QuizAttempts
                    .Where(a => userIds.Contains(a.UserId))
                    .Include(a => a.AttemptAnswers)
                    .ToListAsync();

                // za svakog user-a izaberemo najnoviji pokušaj (StartTime ili CreatedAt)
                var latestPerUser = attempts
                    .GroupBy(a => a.UserId)
                    .Select(g => g
                        .OrderByDescending(a => a.StartTime != default ? a.StartTime : a.CreatedAt)
                        .First())
                    .ToList();

                // mapa userId -> username iz memorije (fallback na prazno)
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

                // DEBUG: log payload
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

        // --- DB operations: create/get/getAll using IServiceScopeFactory ---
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
            await db.SaveChangesAsync();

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

        private readonly ConcurrentDictionary<string, HashSet<WebSocket>> _finishedSockets = new();

        // Obeležavanje socket-a kao završenog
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

        // Provera da li su svi u sobi završili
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

        // Resetovanje finished state za sobu (npr. posle sledećeg pitanja)
        public Task ResetFinishedAsync(string room)
        {
            _finishedSockets.TryRemove(room, out _);
            return Task.CompletedTask;
        }
    }
}