using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.JsonWebTokens;
using Quizback.Aplication.DTOs.Multiplayer;
using Quizback.Aplication.DTOs.Quiz;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Infrastructure.AppDbContext;
using System.Security.Claims;

namespace Quizback.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class QuizAttemptController : ControllerBase
    {
        private readonly IQuizAttemptService _svc;
        private readonly AppDbContext _db;

        public QuizAttemptController(IQuizAttemptService svc, AppDbContext db)
        {
            _svc = svc;
            _db = db;
        }

        private int CurrentUserId()
        {
            var idClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            return int.TryParse(idClaim, out var id) ? id : 0;
        }

        [HttpPost("start")]
        [Authorize]
        public async Task<IActionResult> Start([FromBody] StartQuizAttemptRequest req)
        {
            var sub = User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value
                      ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (string.IsNullOrEmpty(sub) || !int.TryParse(sub, out var userId))
            {
                return Unauthorized("Invalid token or missing user id.");
            }

            req.UserId = userId;

            try
            {
                var resp = await _svc.StartAttemptAsync(req);
                return Ok(new { data = resp });
            }
            catch (KeyNotFoundException knf)
            {
                return NotFound(new { message = knf.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = ex.Message });
            }
        }


        [HttpPatch("{attemptId}/answer")]
        [Authorize]
        public async Task<IActionResult> SaveAnswer(int attemptId, [FromBody] SaveAnswerRequest req)
        {
            var userId = CurrentUserId();
            await _svc.SaveAnswerAsync(attemptId, req, userId);
            return NoContent();
        }

        [HttpPost("finish")]
        [Authorize]
        public async Task<ActionResult<QuizResultResponse>> Finish([FromBody] FinishQuizAttemptRequest req)
        {
            var userId = CurrentUserId();
            var res = await _svc.FinishAttemptAsync(req, userId);

            await _db.Database.ExecuteSqlRawAsync(@"
            UPDATE public.""AttemptAnswers""
            SET ""IsFastest"" = FALSE
            WHERE ""IsFastest"" = TRUE;");

            return Ok(res);
        }

        [HttpGet("attempt/{attemptId}")]
        [Authorize]
        public async Task<ActionResult<QuizResultResponse>> GetAttempt(int attemptId)
        {
            var userId = CurrentUserId();

            bool isAdmin = User.IsInRole("Admin") ||
                           User.Claims.Any(c => c.Type == ClaimTypes.Role && c.Value == "Admin") ||
                           User.Claims.Any(c => (c.Type == "role" || c.Type == "roles" || c.Type == "http://schemas.microsoft.com/ws/2008/06/identity/claims/role") && c.Value.Split(',').Contains("Admin"));

            try
            {
                var res = await _svc.GetAttemptResultAsync(attemptId, userId, isAdmin);
                return Ok(res);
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

        [HttpGet("history")]
        [Authorize]
        public async Task<ActionResult<List<UserAttemptHistoryResponse>>> History()
        {
            var userId = CurrentUserId();
            var res = await _svc.GetUserHistoryAsync(userId);
            return Ok(res);
        }
        [HttpGet("history1/{quizId}")]
        [Authorize]
        public async Task<ActionResult<List<UserAttemptHistoryResponse>>> History1(int quizId)
        {
            var userId = CurrentUserId();
            var res = await _svc.GetUserHistoryAsync(userId, quizId);
            return Ok(res);
        }

        [HttpGet("allresults")]
        [Authorize]
        public async Task<ActionResult<List<UserAttemptHistoryResponse>>> AllResults()
        {
            var userId = CurrentUserId();
            var res = await _svc.GetAllResultsAsync();
            return Ok(res);
        }

        [HttpGet("leaderboard/{quizId}")]
        [Authorize]
        public async Task<ActionResult<List<LeaderboardEntryResponse>>> Leaderboard(int quizId, [FromQuery] string? period = null, [FromQuery] int topN = 50)
        {
            var res = await _svc.GetLeaderboardAsync(quizId, period, topN);
            return Ok(res);
        }


        //Live QUiz

        [HttpPatch("{attemptId}/submit")]
        [Authorize]
        public async Task<IActionResult> LiveSubmit(int attemptId, [FromBody] SaveAnswerRequest req)
        {
            var userId = CurrentUserId();
            try
            {
                var res = await _svc.SubmitAnswerAsync(attemptId, req, userId);
                return Ok(new { data = res });
            }
            catch (KeyNotFoundException knf)
            {
                return NotFound(new { message = knf.Message });
            }
            catch (UnauthorizedAccessException ua)
            {
                Console.WriteLine(ua);
                return Forbid();
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = ex.Message });
            }
        }

        [HttpGet("{attemptId}/points")]
        [Authorize]
        public async Task<ActionResult<AttemptPointsResponse>> Points(int attemptId)
        {
            var userId = CurrentUserId();

            bool isAdmin = User.IsInRole("Admin") ||
                           User.Claims.Any(c => c.Type == ClaimTypes.Role && c.Value == "Admin") ||
                           User.Claims.Any(c => (c.Type == "role" || c.Type == "roles" || c.Type == "http://schemas.microsoft.com/ws/2008/06/identity/claims/role") && c.Value.Split(',').Contains("Admin"));

            try
            {
                var resp = await _svc.GetAttemptPointsAsync(attemptId, userId, isAdmin);
                return Ok(new { data = resp });
            }
            catch (KeyNotFoundException knf)
            {
                return NotFound(new { message = knf.Message });
            }
            catch (UnauthorizedAccessException)
            {
                return Forbid();
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = ex.Message });
            }
        }

    }
}
