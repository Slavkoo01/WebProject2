using Microsoft.EntityFrameworkCore;
using Quizback.Aplication.DTOs;
using Quizback.Aplication.DTOs.Quiz;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Domain;
using Quizback.Domain.Entities.Quiz;
using Quizback.Domain.Enums;
using Quizback.Infrastructure.AppDbContext;

namespace Quizback.Aplication.Services
{
    public class QuizService : IQuizService
    {
        private readonly AppDbContext _context;

        public QuizService(AppDbContext context)
        {
            _context = context;
        }

        public async Task<ResponsePayload<GetQuizResponse>> CreateQuizAsync(CreateQuizRequest request)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(request.Title))
                {
                    return new ResponsePayload<GetQuizResponse>
                    {
                        Status = ResponseStatus.BadRequest,
                        Message = "Title cannot be empty."
                    };
                }

                var quiz = new Quiz
                {
                    Title = request.Title,
                    Description = request.Description,
                    Difficulty = request.Difficulty,
                    TimeLimit = request.TimeLimit
                };

                if (request.Categories != null)
                {
                    var distinct = request.Categories
                        .Distinct()
                        .ToList();

                    quiz.Categories = distinct
                        .Select(cat => new QuizCategories
                        {
                            Category = cat,
                            Quiz = quiz
                        })
                        .ToList();
                }

                await _context.Quizzes.AddAsync(quiz);
                await _context.SaveChangesAsync();

                var quizDto = new GetQuizResponse
                {
                    Id = quiz.Id,
                    Title = quiz.Title,
                    Description = quiz.Description,
                    NumberOfQuestions = quiz.NumberOfQuestions,
                    Difficulty = quiz.Difficulty,
                    Categories = quiz.Categories.Select(cc => cc.Category).ToList(),
                    TimeLimit = quiz.TimeLimit
                };

                return new ResponsePayload<GetQuizResponse>(quizDto, ResponseStatus.Created, "Quiz created successfully.");
            }
            catch (Exception ex)
            {
                return new ResponsePayload<GetQuizResponse>
                {
                    Status = ResponseStatus.InternalServerError,
                    Message = $"An error occurred while creating the quiz: {ex.Message}"
                };
            }
        }

        public async Task<ResponsePayload<GetQuizResponse>> UpdateQuizAsync(int quizId, UpdateQuizRequest request)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(request.Title))
                {
                    return new ResponsePayload<GetQuizResponse>
                    {
                        Status = ResponseStatus.BadRequest,
                        Message = "Title cannot be empty."
                    };
                }

                var quiz = await _context.Quizzes
                    .Include(q => q.Categories)
                    .FirstOrDefaultAsync(q => q.Id == quizId);

                if (quiz == null)
                {
                    return new ResponsePayload<GetQuizResponse>
                    {
                        Status = ResponseStatus.NotFound,
                        Message = $"Quiz with id {quizId} not found."
                    };
                }

                quiz.Title = request.Title;
                quiz.Description = request.Description;
                quiz.Difficulty = request.Difficulty;
                quiz.TimeLimit = request.TimeLimit;

                var requested = (request.Categories ?? Enumerable.Empty<QuizCategory>()).Distinct().ToList();
                var existing = quiz.Categories.Select(cc => cc.Category).ToList();

                var toRemove = quiz.Categories.Where(cc => !requested.Contains(cc.Category)).ToList();
                foreach (var rem in toRemove)
                {
                    quiz.Categories.Remove(rem);
                }

                var toAdd = requested.Where(r => !existing.Contains(r)).ToList();
                foreach (var cat in toAdd)
                {
                    quiz.Categories.Add(new QuizCategories
                    {
                        QuizId = quiz.Id,
                        Category = cat,
                        Quiz = quiz
                    });
                }

                _context.Quizzes.Update(quiz);
                await _context.SaveChangesAsync();

                var quizDto = new GetQuizResponse
                {
                    Id = quiz.Id,
                    Title = quiz.Title,
                    Description = quiz.Description,
                    NumberOfQuestions = quiz.NumberOfQuestions,
                    Difficulty = quiz.Difficulty,
                    Categories = quiz.Categories.Select(cc => cc.Category).ToList(),
                    TimeLimit = quiz.TimeLimit
                };

                return new ResponsePayload<GetQuizResponse>(quizDto, ResponseStatus.OK, "Quiz updated successfully.");
            }
            catch (Exception ex)
            {
                return new ResponsePayload<GetQuizResponse>
                {
                    Status = ResponseStatus.InternalServerError,
                    Message = $"An error occurred while updating the quiz: {ex.Message}"
                };
            }
        }

        public async Task<ResponsePayload<List<GetQuestionResponse>>> GetQuizQuestions(int quizId)
        {
            try
            {
                var quizExists = await _context.Quizzes.AnyAsync(q => q.Id == quizId);
                if (!quizExists)
                {
                    return new ResponsePayload<List<GetQuestionResponse>>
                    {
                        Status = ResponseStatus.NotFound,
                        Message = $"Quiz with id {quizId} not found."
                    };
                }

                var questions = await _context.Questions
                    .Where(q => q.QuizId == quizId)
                    .Include(q => q.AnswerOptions)
                    .ToListAsync();

                var questionDtos = questions.Select(q => new GetQuestionResponse
                {
                    Id = q.Id,
                    Text = q.Text,
                    Type = q.Type,
                    AnswerOptions = q.AnswerOptions
                        .Select(a => new AnswerOptionDto
                        {
                            Id = a.Id,
                            Text = a.Text,
                            IsCorrect = a.IsCorrect
                        })
                        .ToList(),
                    CorrectAnswerText = q.Type == QuestionType.FillInTheBlank
                        ? q.AnswerOptions.FirstOrDefault()?.CorrectAnswerText
                        : null
                }).ToList();

                return new ResponsePayload<List<GetQuestionResponse>>(questionDtos, ResponseStatus.OK, "Questions retrieved successfully.");
            }
            catch (Exception ex)
            {
                return new ResponsePayload<List<GetQuestionResponse>>
                {
                    Status = ResponseStatus.InternalServerError,
                    Message = $"An error occurred while retrieving quiz questions: {ex.Message}"
                };
            }
        }

        public async Task<ResponsePayload<GetQuizResponse>> GetQuizWithoutQuestions(int quizId)
        {
            try
            {
                var quiz = await _context.Quizzes
                    .Where(q => q.Id == quizId)
                    .Select(q => new
                    {
                        q.Id,
                        q.Title,
                        q.Description,
                        q.NumberOfQuestions,
                        q.Difficulty,
                        q.TimeLimit,
                        CategoryEnums = q.Categories.Select(cc => cc.Category).ToList()
                    })
                    .FirstOrDefaultAsync();

                if (quiz == null)
                {
                    return new ResponsePayload<GetQuizResponse>
                    {
                        Status = ResponseStatus.NotFound,
                        Message = $"Quiz with id {quizId} not found."
                    };
                }

                var dto = new GetQuizResponse
                {
                    Id = quiz.Id,
                    Title = quiz.Title,
                    Description = quiz.Description,
                    NumberOfQuestions = quiz.NumberOfQuestions,
                    Difficulty = quiz.Difficulty,
                    Categories = quiz.CategoryEnums,
                    TimeLimit = quiz.TimeLimit
                };

                return new ResponsePayload<GetQuizResponse>(dto, ResponseStatus.OK, "Quiz retrieved successfully.");
            }
            catch (Exception ex)
            {
                return new ResponsePayload<GetQuizResponse>
                {
                    Status = ResponseStatus.InternalServerError,
                    Message = $"An error occurred while retrieving quiz: {ex.Message}"
                };
            }
        }

        public async Task<ResponsePayload<string>> DeleteQuizAsync(int quizId)
        {
            var quiz = await _context.Quizzes
                .Include(q => q.Questions)
                .FirstOrDefaultAsync(q => q.Id == quizId);

            if (quiz == null)
                return new ResponsePayload<string>(
                    ResponseStatus.NotFound,
                    $"Quiz with id {quizId} not found."
                );

            _context.Questions.RemoveRange(quiz.Questions);
            _context.Quizzes.Remove(quiz);

            await _context.SaveChangesAsync();

            return new ResponsePayload<string>(
                "Deleted",
                ResponseStatus.OK,
                "Quiz and related questions deleted successfully."
            );
        }

        public async Task<ResponsePayload<List<GetQuizResponse>>> GetAllQuizzesAsync()
        {
            try
            {
                var quizzes = await _context.Quizzes
                    .AsNoTracking()
                    .Select(q => new GetQuizResponse
                    {
                        Id = q.Id,
                        Title = q.Title,
                        Description = q.Description,
                        NumberOfQuestions = q.NumberOfQuestions,
                        Difficulty = q.Difficulty,
                        Categories = q.Categories.Select(cc => cc.Category).ToList(),
                        TimeLimit = q.TimeLimit
                    })
                    .ToListAsync();

                return new ResponsePayload<List<GetQuizResponse>>(quizzes, ResponseStatus.OK, "Quizzes retrieved successfully.");
            }
            catch (Exception ex)
            {
                return new ResponsePayload<List<GetQuizResponse>>
                {
                    Status = ResponseStatus.InternalServerError,
                    Message = $"An error occurred while retrieving quizzes: {ex.Message}"
                };
            }
        }
    }
}
