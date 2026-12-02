using Microsoft.AspNetCore.Mvc;
using YAZTEK.API.DTOs;
using YAZTEK.API.Services;

namespace YAZTEK.API.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class ReadingTextsController : ControllerBase
    {
        private readonly IReadingTextService _service;

        public ReadingTextsController(IReadingTextService service)
        {
            _service = service;
        }

        [HttpGet]
        public async Task<ActionResult<List<ReadingTextDto>>> GetAll([FromQuery] int? gradeLevel)
        {
            var texts = await _service.GetAllAsync(gradeLevel);
            return Ok(texts);
        }

        [HttpGet("{id:int}")]
        public async Task<ActionResult<ReadingTextDto>> GetById(int id)
        {
            var text = await _service.GetByIdAsync(id);
            if (text is null) return NotFound();
            return Ok(text);
        }

        [HttpPost]
        public async Task<ActionResult<ReadingTextDto>> Create([FromBody] CreateReadingTextDto dto)
        {
            var created = await _service.CreateAsync(dto);
            return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
        }

        [HttpPut("{id:int}")]
        public async Task<IActionResult> Update(int id, [FromBody] CreateReadingTextDto dto)
        {
            var updated = await _service.UpdateAsync(id, dto);
            if (!updated) return NotFound();
            return NoContent();
        }

        [HttpDelete("{id:int}")]
        public async Task<IActionResult> Delete(int id)
        {
            var deleted = await _service.DeleteAsync(id);
            if (!deleted) return NotFound();
            return NoContent();
        }
    }
}