using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Quizback.Domain.Entities.Multiplayer;

namespace Quizback.Infrastructure.EFBuilder
{
    internal class RoomBuilder : IEntityTypeConfiguration<Room>
    {
        public void Configure(EntityTypeBuilder<Room> builder)
        {
            builder.ToTable("Rooms");

            builder.HasKey(r => r.Id);

            builder.Property(r => r.Name)
                .IsRequired()
                .HasMaxLength(200);

            builder.Property(r => r.QuizId).IsRequired();

            builder.Property(r => r.QuizTitle)
                .IsRequired()
                .HasMaxLength(250);

            // Postgres timestamp (no tz) – optional to state explicitly
            builder.Property(r => r.StartAt)
                   .HasColumnType("timestamp without time zone");

            builder.Property(r => r.CreatedAt)
                   .HasColumnType("timestamp without time zone")
                   .HasDefaultValueSql("now() at time zone 'utc'")
                   .ValueGeneratedOnAdd();

            builder.HasIndex(r => r.QuizId).HasDatabaseName("IX_Rooms_QuizId");
        }
    }
}
