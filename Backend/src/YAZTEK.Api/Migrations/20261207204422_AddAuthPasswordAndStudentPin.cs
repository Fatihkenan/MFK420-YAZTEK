using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace YAZTEK.API.Migrations
{
    /// <inheritdoc />
    public partial class AddAuthPasswordAndStudentPin : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "LoginPin",
                table: "Students",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "PasswordHash",
                table: "Mentors",
                type: "text",
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "LoginPin",
                table: "Students");

            migrationBuilder.DropColumn(
                name: "PasswordHash",
                table: "Mentors");
        }
    }
}
