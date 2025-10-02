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
    public class QuestionsController(IQuestionService questionService) : ControllerBase
    {
        [HttpPost]
        [Route("create")]
        [Authorize]
        public async Task<IActionResult> CreateQuestion([FromBody] CreateQuestionRequest request)
        {
            var result = await questionService.CreateQuestionAsync(request);

            return result.Status switch
            {
                ResponseStatus.Created => Ok(new { data = result.Data, message = result.Message }),
                ResponseStatus.BadRequest => BadRequest(new { error = result.Message }),
                ResponseStatus.NotFound => NotFound(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }

        [HttpPut]
        [Route("update/{questionId:int}")]
        [Authorize]
        public async Task<IActionResult> UpdateQuestion(int questionId, [FromBody] UpdateQuestionRequest request)
        {
            var result = await questionService.UpdateQuestionAsync(questionId, request);

            return result.Status switch
            {
                ResponseStatus.OK => Ok(new { data = result.Data, message = result.Message }),
                ResponseStatus.NotFound => NotFound(new { error = result.Message }),
                ResponseStatus.BadRequest => BadRequest(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }

        [HttpDelete]
        [Route("delete/{questionId}")]
        [Authorize]
        public async Task<IActionResult> DeleteQuestion(int questionId)
        {
            var result = await questionService.DeleteQuestionAsync(questionId);

            return result.Status switch
            {
                ResponseStatus.OK => Ok(new { message = result.Message }),
                ResponseStatus.NotFound => NotFound(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }

        [HttpGet]
        [Route("{questionId}")]
        [Authorize]
        public async Task<IActionResult> GetQuestionById(int questionId)
        {
            var result = await questionService.GetQuestionByIdAsync(questionId);

            return result.Status switch
            {
                ResponseStatus.OK => Ok(new { data = result.Data, message = result.Message }),
                ResponseStatus.NotFound => NotFound(new { error = result.Message }),
                _ => StatusCode(StatusCodes.Status500InternalServerError, new { error = result.Message })
            };
        }

    }
}
