using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Quizback.Migrations
{
    /// <inheritdoc />
    public partial class RemovingUniqueConstraintFromAttemptAnswerIsFastest : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Drop the UNIQUE filtered index
            migrationBuilder.Sql(@"DROP INDEX IF EXISTS public.""FastestAnswered"";");

            // Optional: recreate as NON-UNIQUE filtered index for perf
            migrationBuilder.Sql(@"
            CREATE INDEX ""FastestAnswered""
            ON public.""AttemptAnswers"" (""QuestionId"")
            WHERE (""IsFastest"" = TRUE);
        ");
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Rollback: drop non-unique and recreate the unique filtered index
            migrationBuilder.Sql(@"DROP INDEX IF EXISTS public.""FastestAnswered"";");

            migrationBuilder.Sql(@"
            CREATE UNIQUE INDEX ""FastestAnswered""
            ON public.""AttemptAnswers"" (""QuestionId"")
            WHERE (""IsFastest"" = TRUE);
        ");
        }
    }
}
