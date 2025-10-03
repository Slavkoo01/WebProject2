using Microsoft.AspNetCore.Mvc;
using Quizback.Aplication.DTOs;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Domain.Enums;

namespace Quizback.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class AuthController(IAuthService authService) : ControllerBase
    {

        [HttpPost("register")]
        public async Task<ActionResult> Register([FromBody] RegisterUserRequest request)
        {
            var result = await authService.Register(request);

            return result.Status switch
            {
                ResponseStatus.Created => Ok(new { token = result.Data, message = result.Message }),
                ResponseStatus.BadRequest => BadRequest(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }

        [HttpPost("login")]
        public async Task<ActionResult> Login([FromBody] LoginUserRequest request)
        {
            var result = await authService.Login(request);
            return result.Status switch
            {
                ResponseStatus.OK => Ok(new { token = result.Data, message = result.Message }),
                ResponseStatus.BadRequest => BadRequest(new { error = result.Message }),
                ResponseStatus.NotFound => NotFound(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }
    }
}
