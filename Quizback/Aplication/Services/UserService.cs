using Microsoft.AspNetCore.Identity;
using Quizback.Aplication.DTOs;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Domain.Entities.Users;
using Quizback.Infrastructure.AppDbContext;
using System.Reflection;
using Microsoft.EntityFrameworkCore;

namespace Quizback.Aplication.Services
{
    public class UserService : IUserService
    {
        private readonly AppDbContext _db;
        private readonly PasswordHasher<User> _passwordHasher = new();

        public UserService(AppDbContext db) => _db = db;

        public async Task<UserProfileResponse?> GetByIdAsync(int id)
        {
            var user = await _db.Users
                .AsNoTracking()
                .Where(u => u.Id == id)
                .Select(u => new UserProfileResponse
                {
                    Id = u.Id,
                    Username = u.Username,
                    Email = u.Email,
                    Role = u.Role.ToString(),
                    ProfilePicture = u.ProfilePicture
                })
                .FirstOrDefaultAsync();

            return user;
        }

        public async Task<bool> UpdateAsync(int targetUserId, UpdateUserRequest dto, int performingUserId, bool isAdmin = false)
        {
            var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == targetUserId);
            if (user == null) throw new KeyNotFoundException("User not found.");

            if (performingUserId != targetUserId && !isAdmin)
                throw new UnauthorizedAccessException("Not allowed to edit this user.");

            if (!string.IsNullOrWhiteSpace(dto.Username) && dto.Username != user.Username)
            {
                var exists = await _db.Users.AnyAsync(u => u.Username == dto.Username && u.Id != user.Id);
                if (exists) throw new InvalidOperationException("Username already taken.");
                user.Username = dto.Username;
            }

            if (!string.IsNullOrWhiteSpace(dto.NewPassword))
            {
                if (!isAdmin && performingUserId == targetUserId)
                {
                    var currentHash = GetPasswordHash(user);
                    if (string.IsNullOrEmpty(currentHash))
                        throw new InvalidOperationException("No stored password to verify against.");

                    if (string.IsNullOrWhiteSpace(dto.CurrentPassword))
                        throw new UnauthorizedAccessException("Current password required to change password.");

                    var verify = _passwordHasher.VerifyHashedPassword(user, currentHash, dto.CurrentPassword);
                    if (verify == PasswordVerificationResult.Failed)
                        throw new UnauthorizedAccessException("Current password is incorrect.");
                }

                var newHash = _passwordHasher.HashPassword(user, dto.NewPassword);
                SetPasswordHash(user, newHash);
            }

            if (dto.ImageBytes != null && dto.ImageBytes.Length > 0)
            {
                var picProp = user.GetType().GetProperty("ProfilePicture", BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
                if (picProp != null && picProp.CanWrite && picProp.PropertyType == typeof(byte[]))
                {
                    picProp.SetValue(user, dto.ImageBytes);
                }
                else
                {
                    var b64 = Convert.ToBase64String(dto.ImageBytes);
                    var imagePropertyNames = new[] { "ProfileImageUrl", "ImageUrl", "AvatarUrl", "Avatar", "ProfileImage" };
                    var userType = user.GetType();
                    foreach (var name in imagePropertyNames)
                    {
                        var prop = userType.GetProperty(name, BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
                        if (prop != null && prop.CanWrite && prop.PropertyType == typeof(string))
                        {
                            prop.SetValue(user, $"data:image;base64,{b64}");
                            break;
                        }
                    }
                }
            }
            else if (!string.IsNullOrWhiteSpace(dto.ImageBase64OrUrl))
            {
                var imageVal = dto.ImageBase64OrUrl.Trim();

                if (imageVal.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
                {
                    var commaIdx = imageVal.IndexOf(',', StringComparison.Ordinal);
                    if (commaIdx >= 0)
                    {
                        var b64 = imageVal.Substring(commaIdx + 1);
                        try
                        {
                            var bytes = Convert.FromBase64String(b64);
                            var picProp = user.GetType().GetProperty("ProfilePicture", BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
                            if (picProp != null && picProp.CanWrite && picProp.PropertyType == typeof(byte[]))
                            {
                                picProp.SetValue(user, bytes);
                            }
                            else
                            {
                                var imagePropertyNames = new[] { "ProfileImageUrl", "ImageUrl", "AvatarUrl", "Avatar", "ProfileImage" };
                                var userType = user.GetType();
                                foreach (var name in imagePropertyNames)
                                {
                                    var prop = userType.GetProperty(name, BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
                                    if (prop != null && prop.CanWrite && prop.PropertyType == typeof(string))
                                    {
                                        prop.SetValue(user, imageVal);
                                        break;
                                    }
                                }
                            }
                        }
                        catch (FormatException)
                        {
                            throw new InvalidOperationException("Invalid image base64 data.");
                        }
                    }
                }
                else if (Uri.IsWellFormedUriString(imageVal, UriKind.Absolute))
                {
                    var imagePropertyNames = new[] { "ProfileImageUrl", "ImageUrl", "AvatarUrl", "Avatar", "ProfileImage" };
                    var userType = user.GetType();
                    foreach (var name in imagePropertyNames)
                    {
                        var prop = userType.GetProperty(name, BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
                        if (prop != null && prop.CanWrite && prop.PropertyType == typeof(string))
                        {
                            prop.SetValue(user, imageVal);
                            break;
                        }
                    }
                }
                else
                {
                    try
                    {
                        var bytes = Convert.FromBase64String(imageVal);
                        var picProp = user.GetType().GetProperty("ProfilePicture", BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
                        if (picProp != null && picProp.CanWrite && picProp.PropertyType == typeof(byte[]))
                        {
                            picProp.SetValue(user, bytes);
                        }
                        else
                        {
                            var imagePropertyNames = new[] { "ProfileImageUrl", "ImageUrl", "AvatarUrl", "Avatar", "ProfileImage" };
                            var userType = user.GetType();
                            foreach (var name in imagePropertyNames)
                            {
                                var prop = userType.GetProperty(name, BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
                                if (prop != null && prop.CanWrite && prop.PropertyType == typeof(string))
                                {
                                    prop.SetValue(user, $"data:image;base64,{imageVal}");
                                    break;
                                }
                            }
                        }
                    }
                    catch (FormatException)
                    {
                        throw new InvalidOperationException("Invalid image base64 string.");
                    }
                }
            }

            _db.Users.Update(user);
            await _db.SaveChangesAsync();
            return true;
        }

        public async Task DeleteAsync(int targetUserId, int performingUserId, bool isAdmin = false)
        {
            if (performingUserId != targetUserId && !isAdmin)
                throw new UnauthorizedAccessException("Not allowed to delete this user.");

            var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == targetUserId);
            if (user == null) throw new KeyNotFoundException("User not found.");

            _db.Users.Remove(user);
            await _db.SaveChangesAsync();
        }
        private string? GetPasswordHash(User user)
        {
            var t = user.GetType();
            var p = t.GetProperty("PasswordHash", BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase)
                    ?? t.GetProperty("Password", BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
            return p?.GetValue(user) as string;
        }

        private void SetPasswordHash(User user, string newHash)
        {
            var t = user.GetType();
            var p = t.GetProperty("PasswordHash", BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase)
                    ?? t.GetProperty("Password", BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);

            if (p != null && p.CanWrite && p.PropertyType == typeof(string))
                p.SetValue(user, newHash);
            else
                throw new InvalidOperationException("User model does not support storing password hash in known property.");
        }
    }
}
