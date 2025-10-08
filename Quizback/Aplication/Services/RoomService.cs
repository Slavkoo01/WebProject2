// Services/RoomService.cs
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Quizback.Aplication.DTOs.Multiplayer;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Infrastructure.AppDbContext;
using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;

namespace Quizback.Aplication.Services
{
    public sealed class RoomService : IRoomService
    {
        private sealed class RoomState
        {
            public ConcurrentDictionary<WebSocket, RoomUserDto> Users { get; } = new();
            public HashSet<WebSocket> ReadyNext { get; } = new();

            public int CurrentIndex { get; set; } = 0;
            public int? CurrentQuestionId { get; set; } = null;

            public int QuizId { get; set; } = 0;
            public int TotalQuestions { get; set; } = 0;

            // in-memory scoring
            public Dictionary<int, int> ScoreByUserId { get; } = new();                // userId -> points
            public Dictionary<int, int> FirstCorrectByQuestion { get; } = new();       // questionId -> userId
            public HashSet<(int userId, int questionId)> CorrectCache { get; } = new();// prevent double-award

            public object LockObj { get; } = new();
        }

        private static readonly JsonSerializerOptions JsonOpts = new()
        {
            PropertyNameCaseInsensitive = true

        };
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ConcurrentDictionary<string, RoomState> _rooms = new();
        private readonly ConcurrentDictionary<WebSocket, string> _socketToRoom = new();

        public RoomService(IServiceScopeFactory scopeFactory)
        {
            _scopeFactory = scopeFactory;
        }

        // ---------------- Presence ----------------

        public async Task JoinAsync(string room, WebSocket socket, RoomUserDto user)
        {
            var st = _rooms.GetOrAdd(room, _ => new RoomState());
            st.Users[socket] = user;
            _socketToRoom[socket] = room;

            await BroadcastToRoomAsync(room, new { type = "user_joined", user });

            // send full users list
            var allUsers = st.Users.Values.ToList();
            await BroadcastToRoomAsync(room, new { type = "room_users", users = allUsers });

            // make sure the room is bound to a quiz and first question is ready
            await EnsureQuizBoundAndFirstQuestionAsync(room, st);
            if (st.CurrentQuestionId != null)
            {
                // Send current question to the new user (not to spam everyone)
                var q = await GetQuestionWithOptionsAsync(st.QuizId, st.CurrentIndex);
                if (q != null)
                {
                    var payload = new
                    {
                        type = "question",
                        index = st.CurrentIndex,
                        total = st.TotalQuestions,
                        question = new
                        {
                            id = q.Id,
                            text = q.Text,
                            options = q.AnswerOptions.Select(o => new { id = o.Id, text = o.Text })
                        }
                    };
                    await SendToAsync(socket, payload);
                }
            }

            // Send initial scoreboard snapshot (in-memory)
            await BroadcastScoreboardAsync(room, st);
        }

        public async Task LeaveAsync(WebSocket socket)
        {
            if (!_socketToRoom.TryRemove(socket, out var room)) return;
            if (!_rooms.TryGetValue(room, out var st)) return;

            if (st.Users.TryRemove(socket, out var user))
            {
                lock (st.LockObj) st.ReadyNext.Remove(socket);

                await BroadcastToRoomAsync(room, new { type = "user_left", user });
                await BroadcastToRoomAsync(room, new { type = "room_users", users = st.Users.Values.ToList() });

                if (st.Users.IsEmpty)
                {
                    _rooms.TryRemove(room, out _);
                }
            }
        }

        // ---------------- Quiz + Questions ----------------

        private async Task EnsureQuizBoundAndFirstQuestionAsync(string room, RoomState st)
        {
            if (st.QuizId != 0 && st.TotalQuestions > 0 && st.CurrentQuestionId != null)
                return;

            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            // room name is numeric id of Rooms table: fetch quiz id
            if (!int.TryParse(room, out var roomId))
                return;

            var roomModel = await db.Rooms.AsNoTracking().FirstOrDefaultAsync(r => r.Id == roomId);
            if (roomModel == null || roomModel.QuizId == null) return;

            var quizId = roomModel.QuizId;
            var questions = await db.Questions
                .Where(q => q.QuizId == quizId)
                .OrderBy(q => q.Id) // simple ordering
                .Select(q => q.Id)
                .ToListAsync();

            if (questions.Count == 0) return;

            lock (st.LockObj)
            {
                st.QuizId = quizId;
                st.TotalQuestions = questions.Count;
                st.CurrentIndex = 0;
                st.CurrentQuestionId = questions[0];
            }

            // broadcast first question to all
            var first = await db.Questions
                .Where(q => q.Id == questions[0])
                .Include(q => q.AnswerOptions)
                .FirstAsync();

            await BroadcastToRoomAsync(room, new
            {
                type = "question",
                index = 0,
                total = st.TotalQuestions,
                question = new
                {
                    id = first.Id,
                    text = first.Text,
                    options = first.AnswerOptions.Select(o => new { id = o.Id, text = o.Text })
                }
            });
        }

        private async Task<Domain.Entities.Quiz.Question?> GetQuestionWithOptionsAsync(int quizId, int index)
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            return await db.Questions
                .Where(x => x.QuizId == quizId)
                .OrderBy(x => x.Id)
                .Skip(index)
                .Take(1)
                .Include(x => x.AnswerOptions)
                .FirstOrDefaultAsync();
        }

        private static bool Grade(Domain.Entities.Quiz.Question q, int[] selected, string? answerText)
        {
            switch ((int)q.Type)
            {
                case 1: // single
                case 3: // true/false
                    if (selected == null || selected.Length != 1) return false;
                    var id = selected[0];
                    return q.AnswerOptions.Any(o => o.Id == id && o.IsCorrect);

                case 2: // multiple
                    if (selected == null || selected.Length == 0) return false;
                    var correct = q.AnswerOptions.Where(o => o.IsCorrect).Select(o => o.Id).OrderBy(x => x).ToArray();
                    var sel = selected.Distinct().OrderBy(x => x).ToArray();
                    return correct.SequenceEqual(sel);

                case 4: // fill-in
                default:
                    var ans = (answerText ?? "").Trim();
                    if (string.IsNullOrEmpty(ans)) return false;
                    return q.AnswerOptions
                        .Where(o => o.IsCorrect || !string.IsNullOrWhiteSpace(o.CorrectAnswerText))
                        .Select(o => (o.CorrectAnswerText ?? o.Text ?? "").Trim())
                        .Any(s => !string.IsNullOrEmpty(s) && string.Equals(s, ans, StringComparison.OrdinalIgnoreCase));
            }
        }

        // ---------------- NEXT (answer + barrier + advance/finish) ----------------

        public async Task<(bool isCorrect, bool gotFastest, int totalScore, bool allReady, bool hasNext, int? nextQuestionId)>
            HandleNextAsync(string room, WebSocket socket, int questionId, int[] selectedOptionIds, string? answerText)
        {
            if (!_rooms.TryGetValue(room, out var st)) return (false, false, 0, false, false, null);
            if (!st.Users.TryGetValue(socket, out var user)) return (false, false, 0, false, false, null);
            var userId = user.Id;

            // grade
            bool isCorrect = false;
            using (var scope = _scopeFactory.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var q = await db.Questions.Include(x => x.AnswerOptions).FirstOrDefaultAsync(x => x.Id == questionId);
                if (q != null) isCorrect = Grade(q, selectedOptionIds ?? Array.Empty<int>(), answerText);
            }

            bool gotFastest = false;
            int totalScore;

            bool allReady;
            bool hasNext;
            int? nextQ = null;

            lock (st.LockObj)
            {
                // base point once per user/question
                if (isCorrect && st.CorrectCache.Add((userId, questionId)))
                {
                    if (!st.ScoreByUserId.ContainsKey(userId)) st.ScoreByUserId[userId] = 0;
                    st.ScoreByUserId[userId] += 1;

                    // fastest (+1) if first correct for this question
                    if (!st.FirstCorrectByQuestion.ContainsKey(questionId))
                    {
                        st.FirstCorrectByQuestion[questionId] = userId;
                        st.ScoreByUserId[userId] += 1;
                        gotFastest = true;
                    }
                }

                // mark ready
                st.ReadyNext.Add(socket);

                // barrier
                allReady = st.Users.Count > 0 && st.ReadyNext.Count == st.Users.Count;

                totalScore = st.ScoreByUserId.TryGetValue(userId, out var s) ? s : 0;

                if (allReady)
                {
                    st.ReadyNext.Clear();
                    st.CurrentIndex++;
                    st.CurrentQuestionId = null;

                    hasNext = st.TotalQuestions > 0 && st.CurrentIndex < st.TotalQuestions;
                }
                else
                {
                    hasNext = false;
                }
            }

            // broadcast incremental
            await BroadcastToRoomAsync(room, new
            {
                type = "score_update",
                user = new { id = userId, username = user.Username },
                score = totalScore,
                questionId
            });

            if (gotFastest)
            {
                await BroadcastToRoomAsync(room, new
                {
                    type = "fastest_awarded",
                    user = new { id = userId, username = user.Username },
                    questionId,
                    points = 1
                });
            }

            // advance or finish
            if (allReady)
            {
                if (hasNext)
                {
                    var next = await GetQuestionWithOptionsAsync(st.QuizId, st.CurrentIndex);
                    if (next != null)
                    {
                        nextQ = next.Id;
                        lock (st.LockObj) st.CurrentQuestionId = next.Id;

                        await BroadcastToRoomAsync(room, new
                        {
                            type = "advance",
                            toIndex = st.CurrentIndex,
                            total = st.TotalQuestions,
                            question = new
                            {
                                id = next.Id,
                                text = next.Text,
                                options = next.AnswerOptions.Select(o => new { id = o.Id, text = o.Text })
                            }
                        });
                    }
                    else
                    {
                        hasNext = false;
                    }
                }

                if (!hasNext)
                {
                    await BroadcastToRoomAsync(room, new { type = "finish" });
                    await FinalizeAndPersistAsync(room);
                }
            }

            return (isCorrect, gotFastest, totalScore, allReady, hasNext, nextQ);
        }

        // ---------------- Persist on finish ----------------

        public async Task FinalizeAndPersistAsync(string room)
        {
            if (!_rooms.TryGetValue(room, out var st)) return;

            List<(int userId, int score)> snapshot;
            int quizId;
            int totalQuestions;

            lock (st.LockObj)
            {
                snapshot = st.ScoreByUserId.Select(kv => (kv.Key, kv.Value)).ToList();
                quizId = st.QuizId;
                totalQuestions = st.TotalQuestions;
            }

            if (quizId == 0) return;

            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            foreach (var (userId, score) in snapshot)
            {
                var attempt = await db.QuizAttempts
                    .Where(a => a.UserId == userId && a.QuizId == quizId && !a.IsCompleted)
                    .OrderByDescending(a => a.StartTime)
                    .FirstOrDefaultAsync();

                if (attempt == null)
                {
                    attempt = new Domain.Entities.Quiz.QuizAttempt
                    {
                        UserId = userId,
                        QuizId = quizId,
                        StartTime = DateTime.UtcNow.AddMinutes(-5), // approximate
                        TotalQuestions = totalQuestions
                    };
                    db.QuizAttempts.Add(attempt);
                }

                attempt.Score = score;
                attempt.CorrectAnswers = Math.Min(score, totalQuestions); // if you use fastest bonus, adjust as needed
                attempt.Percentage = totalQuestions > 0 ? (double)score / totalQuestions * 100.0 : 0.0;
                attempt.EndTime = DateTime.UtcNow;
                attempt.IsCompleted = true;
            }

            await db.SaveChangesAsync();
        }
        public Task<IReadOnlyList<RoomUserDto>> GetUsersAsync(string room)
        {
            if (_rooms.TryGetValue(room, out var st))
                return Task.FromResult<IReadOnlyList<RoomUserDto>>(st.Users.Values.ToList());
            return Task.FromResult<IReadOnlyList<RoomUserDto>>(Array.Empty<RoomUserDto>());
        }
        // ---------------- Utilities ----------------

        public async Task BroadcastToRoomAsync(string room, object payload, WebSocket? except = null)
        {
            if (!_rooms.TryGetValue(room, out var state)) return;

            var json = JsonSerializer.Serialize(payload, JsonOpts);
            var seg = new ArraySegment<byte>(Encoding.UTF8.GetBytes(json));

            var dead = new List<WebSocket>();
            foreach (var s in state.Users.Keys)
            {
                if (except != null && ReferenceEquals(except, s)) continue;
                try
                {
                    if (s.State == WebSocketState.Open)
                        await s.SendAsync(seg, WebSocketMessageType.Text, true, CancellationToken.None);
                    else
                        dead.Add(s);
                }
                catch { dead.Add(s); }
            }

            foreach (var d in dead)
            {
                state.Users.TryRemove(d, out _);
                _socketToRoom.TryRemove(d, out _);
            }
        }

        private async Task SendToAsync(WebSocket socket, object payload)
        {
            string json = JsonSerializer.Serialize(payload, new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
            var bytes = Encoding.UTF8.GetBytes(json);
            await socket.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None);
        }

        private async Task BroadcastScoreboardAsync(string room, RoomState st)
        {
            // include everyone with default 0
            var board = st.Users.Values
                .Select(u => new
                {
                    userId = u.Id,
                    username = u.Username ?? $"User {u.Id}",
                    score = st.ScoreByUserId.TryGetValue(u.Id, out var s) ? s : 0
                })
                .OrderByDescending(x => x.score)
                .ThenBy(x => x.userId)
                .ToList();

            await BroadcastToRoomAsync(room, new { type = "scoreboard_update", scoreboard = board });
        }

    }
}
