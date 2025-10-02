using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Quizback.Aplication.DTOs.Quiz;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Domain.Enums;

namespace Quizback.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    public class QuizController(IQuizService quizService) : ControllerBase
    {
        [HttpPost]
        [Route("create")]
        [Authorize]
        public async Task<IActionResult> CreateQuiz([FromBody] CreateQuizRequest request)
        {
            var result = await quizService.CreateQuizAsync(request);

            return result.Status switch
            {
                ResponseStatus.Created => Ok(new { data = result.Data, message = result.Message }),
                ResponseStatus.BadRequest => BadRequest(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }

        [HttpPut]
        [Route("update/{quizId}")]
        [Authorize]
        public async Task<IActionResult> UpdateQuiz(int quizId, [FromBody] UpdateQuizRequest request)
        {
            var result = await quizService.UpdateQuizAsync(quizId, request);

            return result.Status switch
            {
                ResponseStatus.OK => Ok(new { data = result.Data, message = result.Message }),
                ResponseStatus.NotFound => NotFound(new { error = result.Message }),
                ResponseStatus.BadRequest => BadRequest(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }


        [HttpGet]
        [Route("GetQuizQuestions/{id:int}")]
        [Authorize]
        public async Task<IActionResult> GetQuizQuestions(int id)
        {
            var result = await quizService.GetQuizQuestions(id);

            return result.Status switch
            {
                ResponseStatus.OK => Ok(new { data = result.Data, message = result.Message }),
                ResponseStatus.BadRequest => BadRequest(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }

        [HttpGet]
        [Route("GetQuizWithoutQuestions/{id:int}")]
        [Authorize]
        public async Task<IActionResult> GetQuizWithoutQuestions(int id)
        {
            var result = await quizService.GetQuizWithoutQuestions(id);

            return result.Status switch
            {
                ResponseStatus.OK => Ok(new { data = result.Data, message = result.Message }),
                ResponseStatus.BadRequest => BadRequest(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }

        [HttpDelete]
        [Route("delete/{quizId}")]
        [Authorize]
        public async Task<IActionResult> DeleteQuiz(int quizId)
        {
            var result = await quizService.DeleteQuizAsync(quizId);

            return result.Status switch
            {
                ResponseStatus.OK => Ok(new { message = result.Message }),
                ResponseStatus.NotFound => NotFound(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }

        [HttpGet]
        [Authorize]
        public async Task<IActionResult> GetAll()
        {
            var result = await quizService.GetAllQuizzesAsync();

            return result.Status switch
            {
                ResponseStatus.OK => Ok(new { data = result.Data, message = result.Message }),
                ResponseStatus.BadRequest => BadRequest(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }
    }
}
