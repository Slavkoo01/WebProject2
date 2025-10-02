using Quizback.Aplication.DTOs;
using Quizback.Domain;

namespace Quizback.Aplication.Services.Interfaces
{
    public interface IAuthService
    {
        Task<ResponsePayload<string>> Register(RegisterUserRequest request);
        Task<ResponsePayload<string>> Login(LoginUserRequest request);
    }
}
