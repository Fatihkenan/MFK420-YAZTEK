using Microsoft.EntityFrameworkCore;
using YAZTEK.API.Entities;

namespace YAZTEK.API.Persistence
{
    public class YaztekDbContext : DbContext
    {
        public YaztekDbContext(DbContextOptions<YaztekDbContext> options) : base(options)
        {
        }

        public DbSet<Student> Students { get; set; }
        public DbSet<ReadingText> ReadingTexts { get; set; }
        public DbSet<Mentor> Mentors { get; set; }
        public DbSet<ReadingAnalysis> ReadingAnalyses { get; set; }
        public DbSet<ComprehensionAttempt> ComprehensionAttempts { get; set; }
    }
}