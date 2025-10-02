using Quizback.Aplication.DTOs.Quiz;
using Quizback.Domain;

namespace Quizback.Aplication.Services.Interfaces
{
    public interface IQuizService
    {
        Task<ResponsePayload<GetQuizResponse>> CreateQuizAsync(CreateQuizRequest request);
        Task<ResponsePayload<GetQuizResponse>> UpdateQuizAsync(int quizId, UpdateQuizRequest request);
        Task<ResponsePayload<GetQuizResponse>> GetQuizWithoutQuestions(int quizId);
        Task<ResponsePayload<List<GetQuestionResponse>>> GetQuizQuestions(int quizId);
        Task<ResponsePayload<string>> DeleteQuizAsync(int quizId);
        Task<ResponsePayload<List<GetQuizResponse>>> GetAllQuizzesAsync();
    }
}
