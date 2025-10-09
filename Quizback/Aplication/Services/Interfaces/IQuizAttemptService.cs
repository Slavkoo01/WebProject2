using Quizback.Aplication.DTOs.Multiplayer;
using Quizback.Aplication.DTOs.Quiz;

namespace Quizback.Aplication.Services.Interfaces
{
    public interface IQuizAttemptService
    {
        Task<StartQuizAttemptResponse> StartAttemptAsync(StartQuizAttemptRequest request);
        Task SaveAnswerAsync(int attemptId, SaveAnswerRequest request, int performedByUserId);
        Task<QuizResultResponse> FinishAttemptAsync(FinishQuizAttemptRequest request, int performedByUserId);
        Task<QuizResultResponse> GetAttemptResultAsync(int attemptId, int performingUserId, bool isAdmin = false);
        Task<List<UserAttemptHistoryResponse>> GetUserHistoryAsync(int userId);
        Task<List<UserAttemptHistoryResponse>> GetUserHistoryAsync(int userId, int quizId);
        Task<List<AttemptHistoryResponse>> GetAllResultsAsync();
        Task<List<LeaderboardEntryResponse>> GetLeaderboardAsync(int quizId, string? period = null, int topN = 50);

        //Live Quiz
        Task<AttemptPointsResponse> SubmitAnswerAsync(int attemptId, SaveAnswerRequest request, int performedByUserId);
        Task<AttemptPointsResponse> GetAttemptPointsAsync(int attemptId, int performingUserId, bool isAdmin = false);


    }
}
