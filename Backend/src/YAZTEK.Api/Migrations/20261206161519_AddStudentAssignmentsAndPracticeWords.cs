using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace YAZTEK.API.Migrations
{
    /// <inheritdoc />
    public partial class AddStudentAssignmentsAndPracticeWords : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "AssignedTextIds",
                table: "Students",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "PracticeWords",
                table: "Students",
                type: "text",
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AssignedTextIds",
                table: "Students");

            migrationBuilder.DropColumn(
                name: "PracticeWords",
                table: "Students");
        }
    }
}
