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

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            var student = modelBuilder.Entity<Student>();
            student.HasOne<Mentor>().WithMany().HasForeignKey(s => s.MentorId);
            student.Property(s => s.MentorId).IsConcurrencyToken();
            student.Property(s => s.AssignedTextIds).IsConcurrencyToken();
            student.Property(s => s.ClassName).IsConcurrencyToken();

            var readingText = modelBuilder.Entity<ReadingText>();
            readingText.HasOne<Mentor>()
                .WithMany()
                .HasForeignKey(t => t.MentorId)
                .OnDelete(DeleteBehavior.Cascade);
            readingText.HasIndex(t => t.MentorId);
        }
    }
}