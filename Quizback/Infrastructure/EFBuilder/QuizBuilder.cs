using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Quizback.Domain.Entities.Quiz;

namespace Quizback.Infrastructure.EFBuilder
{
    internal class QuizBuilder: IEntityTypeConfiguration<Quiz>
    {
        public void Configure(EntityTypeBuilder<Quiz> builder)
        {
            builder.Property(e => e.Difficulty)
                .HasConversion<string>();

            builder.HasMany(q => q.Categories)
                .WithOne(l => l.Quiz)
                .HasForeignKey(l => l.QuizId)
                .OnDelete(DeleteBehavior.Cascade);

            builder.HasMany(q => q.QuizAttempts)
                .WithOne(a => a.Quiz)
                .HasForeignKey(a => a.QuizId)
                .OnDelete(DeleteBehavior.Restrict);
        }
    }
}
