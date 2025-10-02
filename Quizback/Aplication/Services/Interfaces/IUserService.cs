using Quizback.Aplication.DTOs;

namespace Quizback.Aplication.Services.Interfaces
{
    public interface IUserService
    {
        Task<UserProfileResponse?> GetByIdAsync(int id);
        Task<bool> UpdateAsync(int targetUserId, UpdateUserRequest dto, int performingUserId, bool isAdmin = false);
        Task DeleteAsync(int targetUserId, int performingUserId, bool isAdmin = false);
    }
}
