using Quizback.Aplication.DTOs.Quiz;
using Quizback.Domain;

namespace Quizback.Aplication.Services.Interfaces
{
    public interface IQuestionService
    {
        Task<ResponsePayload<GetQuestionResponse>> CreateQuestionAsync(CreateQuestionRequest request);
        Task<ResponsePayload<GetQuestionResponse>> UpdateQuestionAsync(int questionId, UpdateQuestionRequest request);
        Task<ResponsePayload<string>> DeleteQuestionAsync(int questionId);
        Task<ResponsePayload<GetQuestionResponse>> GetQuestionByIdAsync(int questionId);
    }
}
