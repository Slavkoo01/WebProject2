using Quizback.Domain.Enums;

namespace Quizback.Domain.Entities.Quiz
{
    public class Quiz
    {
        public int Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public int NumberOfQuestions { get; set; }
        public QuizDifficulty Difficulty { get; set; }
        public TimeSpan TimeLimit { get; set; }
        public ICollection<Question> Questions { get; set; } = new List<Question>();
        public List<QuizCategories> Categories { get; set; } = new List<QuizCategories>();
        public ICollection<QuizAttempt> QuizAttempts { get; set; } = new List<QuizAttempt>();
    }
}
