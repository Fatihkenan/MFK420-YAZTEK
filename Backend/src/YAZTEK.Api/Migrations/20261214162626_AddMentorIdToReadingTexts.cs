using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace YAZTEK.API.Migrations
{
    /// <inheritdoc />
    public partial class AddMentorIdToReadingTexts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "MentorId",
                table: "ReadingTexts",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ReadingTexts_MentorId",
                table: "ReadingTexts",
                column: "MentorId");

            migrationBuilder.AddForeignKey(
                name: "FK_ReadingTexts_Mentors_MentorId",
                table: "ReadingTexts",
                column: "MentorId",
                principalTable: "Mentors",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ReadingTexts_Mentors_MentorId",
                table: "ReadingTexts");

            migrationBuilder.DropIndex(
                name: "IX_ReadingTexts_MentorId",
                table: "ReadingTexts");

            migrationBuilder.DropColumn(
                name: "MentorId",
                table: "ReadingTexts");
        }
    }
}
