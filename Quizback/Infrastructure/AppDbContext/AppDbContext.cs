using Microsoft.EntityFrameworkCore;
using Quizback.Domain.Entities.Multiplayer;
using Quizback.Domain.Entities.Quiz;
using Quizback.Domain.Entities.Users;
using Quizback.Infrastructure.EFBuilder;

namespace Quizback.Infrastructure.AppDbContext
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

        public DbSet<User> Users => Set<User>();
        public DbSet<Quiz> Quizzes => Set<Quiz>();
        public DbSet<Question> Questions => Set<Question>();
        public DbSet<QuestionAnswerOption> QuestionAnswerOptions => Set<QuestionAnswerOption>();
        public DbSet<QuizAttempt> QuizAttempts => Set<QuizAttempt>();
        public DbSet<AttemptAnswer> AttemptAnswers => Set<AttemptAnswer>();
        public DbSet<Room> Rooms => Set<Room>();
        public DbSet<ConnectedUser> ConnectedUsers => Set<ConnectedUser>();

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.ApplyConfiguration(new UserBuilder());
            modelBuilder.ApplyConfiguration(new QuizBuilder());
            modelBuilder.ApplyConfiguration(new QuizCategoriesBuilder());
            modelBuilder.ApplyConfiguration(new RoomBuilder());
            modelBuilder.ApplyConfiguration(new ConnectedUserBuilder());

            modelBuilder.Entity<QuizAttempt>(b =>
            {
                b.HasOne(x => x.User)
                 .WithMany(u => u.QuizAttempts)
                 .HasForeignKey(x => x.UserId)
                 .OnDelete(DeleteBehavior.Restrict);

                b.HasOne(x => x.Quiz)
                 .WithMany(q => q.QuizAttempts)
                 .HasForeignKey(x => x.QuizId)
                 .OnDelete(DeleteBehavior.Restrict);

                b.HasIndex(x => x.QuizId);
                b.HasIndex(x => new { x.UserId, x.CreatedAt });
                b.HasIndex(x => x.Score);

                b.Property(e => e.Score).HasColumnType("numeric(18,2)");
            });

            modelBuilder.Entity<AttemptAnswer>(b =>
            {
                b.HasOne(x => x.Attempt)
                 .WithMany(a => a.AttemptAnswers)
                 .HasForeignKey(x => x.AttemptId)
                 .OnDelete(DeleteBehavior.Restrict)
                 .IsRequired();

                b.HasOne(x => x.Question)
                 .WithMany(q => q.AttemptAnswers)
                 .HasForeignKey(x => x.QuestionId)
                 .OnDelete(DeleteBehavior.Restrict)
                 .IsRequired();

                b.HasIndex(x => new { x.QuestionId })
                 .HasDatabaseName("FastestAnswered")
                 .HasFilter("\"IsFastest\" = TRUE")
                 .IsUnique();

                // int[] → integer[] (native)
                b.Property(e => e.AnswerOptionId).HasColumnType("integer[]");

                b.Property(e => e.PointsAwarded).HasColumnType("numeric(18,2)");

                b.HasIndex(nameof(AttemptAnswer.AttemptId));
                b.HasIndex(nameof(AttemptAnswer.QuestionId));
            });
        }
    }
}
