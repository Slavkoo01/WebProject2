using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Quizback.Aplication.DTOs;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Domain;
using Quizback.Domain.Entities.Users;
using Quizback.Domain.Enums;
using Quizback.Infrastructure.AppDbContext;
using Quizback.Security;
using System.Security.Claims;

namespace Quizback.Controllers
{

    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class UsersController : ControllerBase
    {
        private readonly IUserService _userService;

        public UsersController(IUserService userService)
        {
            _userService = userService;
        }

        [HttpGet("me")]
        [Authorize]
        public async Task<IActionResult> Me()
        {
            var idClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("sub")?.Value;
            if (!int.TryParse(idClaim, out var userId)) return Unauthorized();

            var user = await _userService.GetByIdAsync(userId);
            if (user == null) return NotFound();

            return Ok(user);
        }


        [HttpPost("update/me")]
        [Authorize]
        public async Task<IActionResult> UpdateMe()
        {
            var idClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("sub")?.Value;
            if (!int.TryParse(idClaim, out var performingUserId)) return Unauthorized();

            bool isAdmin = User.IsInRole("Admin") ||
                           User.Claims.Any(c => c.Type == ClaimTypes.Role && c.Value == "Admin") ||
                           User.Claims.Any(c => (c.Type == "role" || c.Type == "roles") && c.Value.Split(',').Contains("Admin"));

            UpdateUserRequest dto = new UpdateUserRequest();

            if (Request.HasFormContentType)
            {
                var form = await Request.ReadFormAsync();
                dto.Username = form["username"].FirstOrDefault();
                dto.CurrentPassword = form["oldPassword"].FirstOrDefault() ?? form["currentPassword"].FirstOrDefault();
                dto.NewPassword = form["newPassword"].FirstOrDefault();

                var file = form.Files.GetFile("avatar") ?? form.Files.GetFile("image") ?? form.Files.FirstOrDefault();
                if (file != null)
                {
                    using var ms = new MemoryStream();
                    await file.CopyToAsync(ms);
                    dto.ImageBytes = ms.ToArray();
                }
            }
            else
            {
                var jsonDto = await HttpContext.Request.ReadFromJsonAsync<UpdateUserRequest>();
                if (jsonDto == null) return BadRequest("Invalid payload.");
                dto = jsonDto;
            }

            try
            {
                await _userService.UpdateAsync(performingUserId, dto, performingUserId, isAdmin);
                return NoContent();
            }
            catch (KeyNotFoundException) { return NotFound(); }
            catch (UnauthorizedAccessException) { return Forbid(); }
            catch (InvalidOperationException ex) { return BadRequest(new { error = ex.Message }); }
        }



        [HttpDelete("{id}")]
        [Authorize]
        public async Task<IActionResult> Delete(int id)
        {
            var idClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("sub")?.Value;
            if (!int.TryParse(idClaim, out var performingUserId)) return Unauthorized();

            bool isAdmin = User.IsInRole("Admin") ||
                           User.Claims.Any(c => c.Type == ClaimTypes.Role && c.Value == "Admin") ||
                           User.Claims.Any(c => (c.Type == "role" || c.Type == "roles") && c.Value.Split(',').Contains("Admin"));

            try
            {
                await _userService.DeleteAsync(id, performingUserId, isAdmin);
                return NoContent();
            }
            catch (KeyNotFoundException)
            {
                return NotFound();
            }
            catch (UnauthorizedAccessException)
            {
                return Forbid();
            }
        }
    }
}
