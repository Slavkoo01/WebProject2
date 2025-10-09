using Quizback.Aplication.DTOs.Multiplayer;
using Quizback.Aplication.DTOs.Quiz;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Domain.Entities.Quiz;
using Quizback.Infrastructure.AppDbContext;
using Microsoft.EntityFrameworkCore;

namespace Quizback.Aplication.Services
{
    public class QuizAttemptService : IQuizAttemptService
    {
        private readonly AppDbContext _db;

        public QuizAttemptService(AppDbContext db)
        {
            _db = db;
        }

        public async Task<StartQuizAttemptResponse> StartAttemptAsync(StartQuizAttemptRequest request)
        {
            var quiz = await _db.Quizzes
                        .Include(q => q.Questions)
                        .FirstOrDefaultAsync(q => q.Id == request.QuizId);

            if (quiz == null) throw new KeyNotFoundException("Quiz not found.");

            var attempt = new QuizAttempt
            {
                QuizId = request.QuizId,
                UserId = request.UserId,
                StartTime = DateTime.UtcNow,
                TotalQuestions = quiz.Questions?.Count ?? 0,
                IsCompleted = false
            };

            _db.QuizAttempts.Add(attempt);
            await _db.SaveChangesAsync();

            DateTime? expireAt = null;
            if (quiz.TimeLimit != default) expireAt = attempt.StartTime.Add(quiz.TimeLimit);

            return new StartQuizAttemptResponse
            {
                AttemptId = attempt.Id,
                StartTime = attempt.StartTime
            };
        }

        private static int[]? ResolveSelectedIdsFromRequest(SaveAnswerRequest request)
        {
            if (request == null) return null;

            if (request.SelectedOptionIds != null && request.SelectedOptionIds.Count > 0)
            {
                return request.SelectedOptionIds.Distinct().ToArray();
            }

            if (request.AnswerOptionId != null && request.AnswerOptionId.Length > 0)
            {
                return request.AnswerOptionId.Distinct().ToArray();
            }

            return null;
        }

        public async Task SaveAnswerAsync(int attemptId, SaveAnswerRequest request, int performedByUserId)
        {
            var attempt = await _db.QuizAttempts
                .FirstOrDefaultAsync(a => a.Id == attemptId);

            if (attempt == null) throw new KeyNotFoundException("Attempt not found.");
            if (attempt.UserId != performedByUserId) throw new UnauthorizedAccessException("Not owner of attempt.");
            if (attempt.IsCompleted) throw new InvalidOperationException("Attempt already completed.");

            var existing = await _db.AttemptAnswers
                .FirstOrDefaultAsync(x => x.AttemptId == attemptId && x.QuestionId == request.QuestionId);

            bool isCorrect = false;
            decimal points = 0m;

            var question = await _db.Questions
                .Include(q => q.AnswerOptions)
                .FirstOrDefaultAsync(q => q.Id == request.QuestionId);

            if (question != null)
            {
                var correctOptions = question.AnswerOptions?
                    .Where(o => o.IsCorrect)
                    .Select(o => o.Id)
                    .Distinct()
                    .OrderBy(i => i)
                    .ToArray() ?? Array.Empty<int>();

                var selectedFromRequest = ResolveSelectedIdsFromRequest(request);
                if (selectedFromRequest != null && selectedFromRequest.Length > 0)
                {
                    var selected = selectedFromRequest.Distinct().OrderBy(i => i).ToArray();
                    isCorrect = selected.SequenceEqual(correctOptions);
                }
                else if (!string.IsNullOrWhiteSpace(request.AnswerText))
                {
                    var userText = request.AnswerText.Trim();
                    isCorrect = question.AnswerOptions?.Any(opt =>
                        string.Equals(opt.CorrectAnswerText?.Trim(), userText, StringComparison.OrdinalIgnoreCase)
                        || string.Equals(opt.Text?.Trim(), userText, StringComparison.OrdinalIgnoreCase)
                    ) == true;
                }

                points = isCorrect ? 1m : 0m;
            }

            var resolvedIds = ResolveSelectedIdsFromRequest(request);

            if (existing != null)
            {
                // --- IMPORTANT: preserve fastest bonus if it already exists in DB ---
                // existing.IsFastest may already be true (awarded by ProcessAnswerAsync).
                // If we blindly set PointsAwarded = points we would overwrite fastest bonus (2 -> 1).
                var prevPoints = existing.PointsAwarded;
                var prevIsFastest = existing.IsFastest;

                existing.AnswerOptionId = resolvedIds;
                existing.AnswerText = request.AnswerText;
                existing.IsCorrect = isCorrect;

                // calculate fastest bonus based on current DB value
                var fastestBonus = existing.IsFastest ? 1m : 0m;
                existing.PointsAwarded = points + fastestBonus;

                existing.AnsweredAt = DateTime.UtcNow;

                Console.WriteLine($"!!!!! UPADLJIVO !!!!! SaveAnswerAsync UPDATE attemptId={attemptId} questionId={request.QuestionId} user={performedByUserId} isCorrect={isCorrect} pointsBase={points} prevPoints={prevPoints} prevIsFastest={prevIsFastest} resultingPoints={existing.PointsAwarded}");

                _db.AttemptAnswers.Update(existing);
            }
            else
            {
                var newAns = new AttemptAnswer
                {
                    AttemptId = attemptId,
                    QuestionId = request.QuestionId,
                    AnswerOptionId = resolvedIds,
                    AnswerText = request.AnswerText,
                    IsCorrect = isCorrect,
                    PointsAwarded = points,
                    AnsweredAt = DateTime.UtcNow
                };

                Console.WriteLine($"!!!!! UPADLJIVO !!!!! SaveAnswerAsync INSERT attemptId={attemptId} questionId={request.QuestionId} user={performedByUserId} isCorrect={isCorrect} points={points}");

                _db.AttemptAnswers.Add(newAns);
            }

            await _db.SaveChangesAsync();
        }

        public async Task<QuizResultResponse> FinishAttemptAsync(FinishQuizAttemptRequest request, int performedByUserId)
        {
            var attempt = await _db.QuizAttempts
                .Include(a => a.Quiz).ThenInclude(q => q.Questions).ThenInclude(qt => qt.AnswerOptions)
                .Include(a => a.AttemptAnswers)
                .FirstOrDefaultAsync(a => a.Id == request.AttemptId);

            if (attempt == null) throw new KeyNotFoundException("Attempt not found.");
            if (attempt.UserId != performedByUserId) throw new UnauthorizedAccessException("Not owner of attempt.");

            if (attempt.IsCompleted) return await GetAttemptResultAsync(attempt.Id, performedByUserId);

            foreach (var a in request.Answers)
            {
                var saveReq = new SaveAnswerRequest
                {
                    QuestionId = a.QuestionId,
                    AnswerOptionId = a.AnswerOptionId,
                    SelectedOptionIds = a?.SelectedOptionIds,
                    AnswerText = a.AnswerText
                };
                await SaveAnswerAsync(attempt.Id, saveReq, performedByUserId);
            }

            await _db.Entry(attempt).Collection(x => x.AttemptAnswers).LoadAsync();
            await _db.Entry(attempt).Reference(x => x.Quiz).LoadAsync();
            await _db.Entry(attempt.Quiz!).Collection(q => q.Questions).LoadAsync();

            attempt.EndTime = DateTime.UtcNow;
            attempt.IsCompleted = true;
            attempt.TotalQuestions = attempt.TotalQuestions > 0 ? attempt.TotalQuestions : (attempt.Quiz?.Questions?.Count ?? attempt.AttemptAnswers.Count);
            attempt.CorrectAnswers = attempt.AttemptAnswers.Count(x => x.IsCorrect);
            attempt.Score = attempt.AttemptAnswers.Sum(x => x.PointsAwarded);
            attempt.Percentage = attempt.TotalQuestions > 0 ? (double)attempt.CorrectAnswers / attempt.TotalQuestions * 100.0 : 0.0;

            await _db.SaveChangesAsync();

            return await GetAttemptResultAsync(attempt.Id, performedByUserId);
        }

        public async Task<QuizResultResponse> GetAttemptResultAsync(int attemptId, int performingUserId, bool isAdmin = false)
        {
            var attempt = await _db.QuizAttempts
                .Include(a => a.Quiz).ThenInclude(q => q.Questions).ThenInclude(qt => qt.AnswerOptions)
                .Include(a => a.AttemptAnswers)
                .FirstOrDefaultAsync(a => a.Id == attemptId);

            if (attempt == null) throw new KeyNotFoundException("Attempt not found.");

            if (attempt.UserId != performingUserId && !isAdmin)
                throw new UnauthorizedAccessException("Not owner of attempt.");

            var questionResults = new List<QuestionResultResponse>();
            var answersLookup = attempt.AttemptAnswers.ToLookup(x => x.QuestionId);

            foreach (var q in attempt.Quiz?.Questions ?? Enumerable.Empty<Question>())
            {
                var userAns = answersLookup[q.Id].FirstOrDefault();

                var correctOptionIds = (q.AnswerOptions ?? Enumerable.Empty<QuestionAnswerOption>())
                    .Where(opt => opt.IsCorrect)
                    .Select(opt => opt.Id)
                    .ToArray();

                var correctTexts = (q.AnswerOptions ?? Enumerable.Empty<QuestionAnswerOption>())
                    .Where(opt => opt.IsCorrect)
                    .Select(opt => opt.CorrectAnswerText ?? opt.Text)
                    .Where(s => !string.IsNullOrWhiteSpace(s))
                    .ToList();

                var correctCombined = string.Join("; ", correctTexts);

                int[] userSelectedIds = Array.Empty<int>();
                string userAnswerText = string.Empty;

                if (userAns != null)
                {
                    if (userAns.AnswerOptionId != null && userAns.AnswerOptionId.Length > 0)
                        userSelectedIds = userAns.AnswerOptionId;

                    if (userSelectedIds.Length > 0)
                    {
                        var selectedTexts = (q.AnswerOptions ?? Enumerable.Empty<QuestionAnswerOption>())
                            .Where(opt => userSelectedIds.Contains(opt.Id))
                            .Select(opt => opt.Text)
                            .Where(s => !string.IsNullOrWhiteSpace(s))
                            .ToArray();

                        userAnswerText = string.Join("; ", selectedTexts);
                    }
                    else if (!string.IsNullOrWhiteSpace(userAns.AnswerText))
                    {
                        userAnswerText = userAns.AnswerText!;
                    }
                }

                questionResults.Add(new QuestionResultResponse
                {
                    QuestionId = q.Id,
                    QuestionText = q.Text ?? string.Empty,
                    UserAnswer = userAnswerText,
                    CorrectAnswer = correctCombined,
                    CorrectOptionIds = correctOptionIds,
                    UserSelectedOptionIds = userSelectedIds,
                    IsCorrect = userAns?.IsCorrect ?? false
                });
            }

            var duration = (attempt.EndTime.HasValue && attempt.StartTime != default)
                ? (attempt.EndTime.Value - attempt.StartTime)
                : TimeSpan.Zero;

            return new QuizResultResponse
            {
                QuizId = attempt.QuizId,
                AttemptId = attempt.Id,
                QuizTitle = attempt.Quiz?.Title ?? string.Empty,
                TotalQuestions = attempt.TotalQuestions,
                CorrectAnswers = attempt.CorrectAnswers,
                Percentage = attempt.Percentage ?? 0,
                Score = attempt.Score,
                Duration = duration,
                QuestionResults = questionResults
            };
        }

        public async Task<List<UserAttemptHistoryResponse>> GetUserHistoryAsync(int userId)
        {
            return await _db.QuizAttempts
                .Where(a => a.UserId == userId && a.IsCompleted)
                .Include(a => a.Quiz)
                .OrderByDescending(a => a.CreatedAt)
                .Select(a => new UserAttemptHistoryResponse
                {
                    AttemptId = a.Id,
                    QuizTitle = a.Quiz!.Title,
                    CompletedAt = a.EndTime ?? a.CreatedAt,
                    Percentage = a.Percentage ?? 0,
                    Score = a.Score
                }).ToListAsync();
        }
        public async Task<List<UserAttemptHistoryResponse>> GetUserHistoryAsync(int userId, int quizId)
        {
            return await _db.QuizAttempts
                .Where(a => a.UserId == userId && a.IsCompleted && a.QuizId == quizId)
                .Include(a => a.Quiz)
                .OrderByDescending(a => a.CreatedAt)
                .Select(a => new UserAttemptHistoryResponse
                {
                    AttemptId = a.Id,
                    QuizTitle = a.Quiz!.Title,
                    CompletedAt = a.EndTime ?? a.CreatedAt,
                    Percentage = a.Percentage ?? 0,
                    Score = a.Score
                }).ToListAsync();
        }
        public async Task<List<AttemptHistoryResponse>> GetAllResultsAsync()
        {
            return await _db.QuizAttempts
                .Where(a => a.IsCompleted)
                .Include(a => a.Quiz)
                .Include(a => a.User)
                .OrderByDescending(a => a.CreatedAt)
                .Select(a => new AttemptHistoryResponse
                {
                    AttemptId = a.Id,
                    QuizTitle = a.Quiz != null ? a.Quiz.Title : string.Empty,
                    CompletedAt = a.EndTime ?? a.CreatedAt,
                    Percentage = a.Percentage ?? 0,
                    Score = a.Score,
                    UserId = a.UserId,
                    UserEmail = a.User != null ? a.User.Email : null
                })
                .AsNoTracking()
                .ToListAsync();
        }


        public async Task<List<LeaderboardEntryResponse>> GetLeaderboardAsync(int quizId, string? period = null, int topN = 50)
        {
            var query = _db.QuizAttempts.Include(a => a.User).Where(a => a.QuizId == quizId && a.IsCompleted);

            if (!string.IsNullOrWhiteSpace(period))
            {
                if (period.Equals("weekly", StringComparison.OrdinalIgnoreCase))
                    query = query.Where(a => a.CreatedAt >= DateTime.UtcNow.AddDays(-7));
                else if (period.Equals("monthly", StringComparison.OrdinalIgnoreCase))
                    query = query.Where(a => a.CreatedAt >= DateTime.UtcNow.AddMonths(-1));
            }

            var list = await query
                .OrderByDescending(a => a.Score)
                .ThenBy(a => a.DurationSeconds ?? int.MaxValue)
                .ThenBy(a => a.CreatedAt)
                .Take(topN)
                .Select(a => new
                {
                    a.UserId,
                    Username = a.User!.Username,
                    a.Score,
                    Percentage = a.Percentage ?? 0,
                    CompletedAt = a.EndTime ?? a.CreatedAt
                })
                .ToListAsync();

            return list.Select((x, idx) => new LeaderboardEntryResponse
            {
                UserId = x.UserId,
                Username = x.Username ?? string.Empty,
                Score = x.Score,
                Percentage = x.Percentage,
                CompletedAt = x.CompletedAt,
                Rank = idx + 1
            }).ToList();
        }


        //Live Quiz
        public async Task<AttemptPointsResponse> SubmitAnswerAsync(int attemptId, SaveAnswerRequest request, int performedByUserId)
        {
            await SaveAnswerAsync(attemptId, request, performedByUserId);

            var result = await GetAttemptPointsAsync(attemptId, performedByUserId);
            return result;
        }

        public async Task<AttemptPointsResponse> GetAttemptPointsAsync(int attemptId, int performingUserId, bool isAdmin = false)
        {
            var attempt = await _db.QuizAttempts
                .Include(a => a.AttemptAnswers)
                .FirstOrDefaultAsync(a => a.Id == attemptId);

            if (attempt == null) throw new KeyNotFoundException("Attempt not found.");

            if (attempt.UserId != performingUserId && !isAdmin)
                throw new UnauthorizedAccessException("Not owner of attempt.");

            var questionPoints = attempt.AttemptAnswers
                .Select(a => new QuestionPointsResponse
                {
                    QuestionId = a.QuestionId,
                    PointsAwarded = a.PointsAwarded,
                    IsCorrect = a.IsCorrect
                })
                .ToList();

            var total = questionPoints.Sum(q => q.PointsAwarded);

            return new AttemptPointsResponse
            {
                AttemptId = attempt.Id,
                TotalPoints = total,
                QuestionPoints = questionPoints
            };
        }
    }
}
