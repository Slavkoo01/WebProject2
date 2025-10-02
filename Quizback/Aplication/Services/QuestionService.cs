using Quizback.Aplication.DTOs;
using Quizback.Aplication.DTOs.Quiz;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Domain;
using Quizback.Domain.Entities.Quiz;
using Quizback.Domain.Enums;
using Quizback.Infrastructure.AppDbContext;
using Microsoft.EntityFrameworkCore;

namespace Quizback.Aplication.Services
{
    public class QuestionService : IQuestionService
    {
        private readonly AppDbContext _context;

        public QuestionService(AppDbContext context)
        {
            _context = context;
        }

        public async Task<ResponsePayload<GetQuestionResponse>> CreateQuestionAsync(CreateQuestionRequest request)
        {
            try
            {
                Quiz? quizExists = await _context.Quizzes.FindAsync(request.QuizId);
                if (quizExists == null)
                {
                    return new ResponsePayload<GetQuestionResponse>
                    {
                        Status = ResponseStatus.NotFound,
                        Message = $"Quiz with id {request.QuizId} not found."
                    };
                }

                var answerOptions = request.Type == QuestionType.FillInTheBlank
                    ? new List<QuestionAnswerOption>()
                    : request.AnswerOptions.Select(a => new QuestionAnswerOption
                    {
                        Text = a.Text,
                        IsCorrect = (bool)a.IsCorrect
                    }).ToList();

                var question = new Question
                {
                    Text = request.Text,
                    Type = request.Type,
                    QuizId = request.QuizId,
                    AnswerOptions = answerOptions
                };

                if (request.Type == QuestionType.FillInTheBlank && !string.IsNullOrWhiteSpace(request.CorrectAnswerText))
                {
                    question.AnswerOptions.Add(new QuestionAnswerOption
                    {
                        CorrectAnswerText = request.CorrectAnswerText,
                        IsCorrect = true
                    });
                }

                _context.Questions.Add(question);
                quizExists.NumberOfQuestions += 1;
                await _context.SaveChangesAsync();

                var dto = new GetQuestionResponse
                {
                    Id = question.Id,
                    Text = question.Text,
                    Type = question.Type,
                    CorrectAnswerText = request.CorrectAnswerText,
                    AnswerOptions = question.AnswerOptions
                        .Where(o => !string.IsNullOrEmpty(o.Text))
                        .Select(o => new AnswerOptionDto
                        {
                            Id = o.Id,
                            Text = o.Text,
                            IsCorrect = o.IsCorrect
                        }).ToList()
                };

                return new ResponsePayload<GetQuestionResponse>(dto, ResponseStatus.Created, "Question created successfully.");
            }
            catch (Exception ex)
            {
                return new ResponsePayload<GetQuestionResponse>
                {
                    Status = ResponseStatus.InternalServerError,
                    Message = $"Error creating question: {ex.Message}"
                };
            }
        }

        public async Task<ResponsePayload<string>> DeleteQuestionAsync(int questionId)
        {
            var question = await _context.Questions.FindAsync(questionId);
            Quiz? quiz = await _context.Quizzes.FindAsync(question.QuizId);

            if (question == null)
                return new ResponsePayload<string>(
                    ResponseStatus.NotFound,
                    $"Question with id {questionId} not found."
                );

            _context.Questions.Remove(question);
            quiz.NumberOfQuestions -= 1;
            await _context.SaveChangesAsync();

            return new ResponsePayload<string>(
                "Deleted",
                ResponseStatus.OK,
                "Question deleted successfully."
            );
        }

        public async Task<ResponsePayload<GetQuestionResponse>> UpdateQuestionAsync(int questionId, UpdateQuestionRequest request)
        {
            try
            {
                var question = await _context.Questions
                    .Include(q => q.AnswerOptions)
                    .FirstOrDefaultAsync(q => q.Id == questionId);

                if (question == null)
                {
                    return new ResponsePayload<GetQuestionResponse>
                    {
                        Status = ResponseStatus.NotFound,
                        Message = $"Question with id {questionId} not found."
                    };
                }

                question.Text = request.Text;
                question.Type = request.Type;

                if (request.Type == QuestionType.FillInTheBlank)
                {
                    _context.QuestionAnswerOptions.RemoveRange(question.AnswerOptions);
                    question.AnswerOptions.Clear();
                    question.AnswerOptions.Add(new QuestionAnswerOption
                    {
                        CorrectAnswerText = request.CorrectAnswerText,
                        IsCorrect = true
                    });
                }
                else
                {
                    _context.QuestionAnswerOptions.RemoveRange(question.AnswerOptions);
                    question.AnswerOptions = request.AnswerOptions.Select(a => new QuestionAnswerOption
                    {
                        Text = a.Text,
                        IsCorrect = (bool)a.IsCorrect
                    }).ToList();
                }

                await _context.SaveChangesAsync();

                var dto = new GetQuestionResponse
                {
                    Id = question.Id,
                    Text = question.Text,
                    Type = question.Type,
                    CorrectAnswerText = request.CorrectAnswerText,
                    AnswerOptions = question.AnswerOptions.Select(o => new AnswerOptionDto
                    {
                        Id = o.Id,
                        Text = o.Text,
                        IsCorrect = o.IsCorrect
                    }).ToList()
                };

                return new ResponsePayload<GetQuestionResponse>(dto, ResponseStatus.OK, "Question updated successfully.");
            }
            catch (Exception ex)
            {
                return new ResponsePayload<GetQuestionResponse>
                {
                    Status = ResponseStatus.InternalServerError,
                    Message = $"Error updating question: {ex.Message}"
                };
            }
        }

        public async Task<ResponsePayload<GetQuestionResponse>> GetQuestionByIdAsync(int questionId)
        {
            try
            {
                var question = await _context.Questions
                    .Include(q => q.AnswerOptions)
                    .FirstOrDefaultAsync(q => q.Id == questionId);

                if (question == null)
                {
                    return new ResponsePayload<GetQuestionResponse>
                    {
                        Status = ResponseStatus.NotFound,
                        Message = $"Question with id {questionId} not found."
                    };
                }

                var dto = new GetQuestionResponse
                {
                    Id = question.Id,
                    Text = question.Text,
                    Type = question.Type,
                    CorrectAnswerText = question.Type == QuestionType.FillInTheBlank
                        ? question.AnswerOptions.FirstOrDefault()?.CorrectAnswerText
                        : null,
                    AnswerOptions = question.AnswerOptions
                        .Where(o => !string.IsNullOrEmpty(o.Text))
                        .Select(o => new AnswerOptionDto
                        {
                            Id = o.Id,
                            Text = o.Text,
                            IsCorrect = o.IsCorrect
                        })
                        .ToList()
                };

                return new ResponsePayload<GetQuestionResponse>(dto, ResponseStatus.OK, "Question retrieved successfully.");
            }
            catch (Exception ex)
            {
                return new ResponsePayload<GetQuestionResponse>
                {
                    Status = ResponseStatus.InternalServerError,
                    Message = $"Error retrieving question: {ex.Message}"
                };
            }
        }

    }
}
