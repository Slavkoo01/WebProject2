using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Quizback.Domain.Entities.Quiz;

namespace Quizback.Infrastructure.EFBuilder
{
    internal class QuizCategoriesBuilder : IEntityTypeConfiguration<QuizCategories>
    {
        public void Configure(EntityTypeBuilder<QuizCategories> builder)
        {
            builder.HasKey(l => new { l.QuizId, l.Category });

            builder.Property(l => l.Category)
                .HasConversion<string>();
        }
    }
}

