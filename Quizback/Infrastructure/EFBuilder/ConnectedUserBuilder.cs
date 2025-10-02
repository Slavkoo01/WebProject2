using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Quizback.Domain.Entities.Multiplayer;

namespace Quizback.Infrastructure.EFBuilder
{
    internal class ConnectedUserBuilder : IEntityTypeConfiguration<ConnectedUser>
    {
        public void Configure(EntityTypeBuilder<ConnectedUser> builder)
        {
            builder.ToTable("ConnectedUsers");

            builder.Ignore(c => c.Socket);

            builder.HasKey(c => new { c.UserId, c.Room });

            builder.Property(c => c.UserId).IsRequired();

            builder.Property(c => c.Username)
                .IsRequired()
                .HasMaxLength(150);

            builder.Property(c => c.Email)
                .HasMaxLength(250);

            // Postgres binary column
            builder.Property(c => c.ProfilePicture)
                .HasColumnType("bytea")
                .IsRequired(false);

            builder.Property(c => c.Room)
                .IsRequired()
                .HasMaxLength(200);

            builder.HasIndex(c => c.Room).HasDatabaseName("IX_ConnectedUsers_Room");
        }
    }
}
