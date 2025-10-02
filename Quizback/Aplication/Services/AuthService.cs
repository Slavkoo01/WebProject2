using Microsoft.AspNetCore.Identity;
using Quizback.Aplication.DTOs;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Domain;
using Quizback.Domain.Entities.Users;
using Quizback.Domain.Enums;
using Quizback.Infrastructure.AppDbContext;
using Quizback.Security;
using Microsoft.EntityFrameworkCore;

namespace Quizback.Aplication.Services
{
    public class AuthService : IAuthService
    {
        private readonly AppDbContext _context;
        private readonly TokenProvider _tokenProvider;

        public AuthService(AppDbContext context, TokenProvider tokenProvider)
        {
            _context = context;
            _tokenProvider = tokenProvider;
        }
        public async Task<ResponsePayload<string>> Register(RegisterUserRequest request)
        {
            try
            {
                if (await _context.Users.AnyAsync(u => u.Email == request.Email) ||
                    await _context.Users.AnyAsync(u => u.Username == request.Username))
                {
                    return new ResponsePayload<string>
                    {
                        Status = ResponseStatus.BadRequest,
                        Message = "The email or username is already in use"
                    };
                }

                var user = new User
                {
                    Username = request.Username,
                    Email = request.Email,
                    PasswordHash = new PasswordHasher<User>().HashPassword(null!, request.Password)
                };

                _context.Users.Add(user);

                try
                {
                    await _context.SaveChangesAsync();
                }
                catch (Microsoft.EntityFrameworkCore.DbUpdateException dbEx)
                {

                    var inner = dbEx.InnerException?.Message ?? dbEx.Message;
                    var entriesInfo = string.Join("; ", dbEx.Entries.Select(e => e.Entity.GetType().Name + (e.State.ToString())));
                    return new ResponsePayload<string>
                    {
                        Status = ResponseStatus.InternalServerError,
                        Message = $"An error occurred while saving the entity changes. DB message: {inner}. Entries: {entriesInfo}"
                    };
                }

                string token = _tokenProvider.Create(user);

                return new ResponsePayload<string>
                {
                    Data = token,
                    Status = ResponseStatus.Created,
                    Message = "Registration successful"
                };
            }
            catch (Exception ex)
            {
                return new ResponsePayload<string>
                {
                    Status = ResponseStatus.InternalServerError,
                    Message = $"An error occurred while processing your request: {ex.Message} {ex.InnerException?.Message}"
                };
            }
        }


        public async Task<ResponsePayload<string>> Login(LoginUserRequest request)
        {
            try
            {
                User? user = await _context.Users.AsNoTracking().SingleOrDefaultAsync(
                    u => u.Email == request.EmailOrUsername ||
                    u.Username == request.EmailOrUsername);

                if (user is null)
                {
                    return new ResponsePayload<string>
                    {
                        Status = ResponseStatus.NotFound,
                        Message = "User not found"
                    };
                }

                var verificationResult = new PasswordHasher<User>().VerifyHashedPassword(user, user.PasswordHash, request.Password);

                if (verificationResult == PasswordVerificationResult.Failed)
                {
                    return new ResponsePayload<string>
                    {
                        Status = ResponseStatus.Unauthorized,
                        Message = "Invalid password"
                    };
                }

                string token = _tokenProvider.Create(user);

                return new ResponsePayload<string>
                {
                    Data = token,
                    Status = ResponseStatus.OK,
                    Message = "Login successful"
                };
            }
            catch (Exception ex)
            {
                return new ResponsePayload<string>
                {
                    Status = ResponseStatus.InternalServerError,
                    Message = $"An error occurred while processing your request: {ex.Message}"
                };
            }
        }
    }
}
