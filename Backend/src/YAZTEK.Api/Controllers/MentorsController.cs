using Microsoft.AspNetCore.Mvc;
using YAZTEK.API.DTOs;
using YAZTEK.API.Services;

namespace YAZTEK.API.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class MentorsController : ControllerBase
    {
        private readonly IMentorService _service;

        public MentorsController(IMentorService service)
        {
            _service = service;
        }

        [HttpGet]
        public async Task<ActionResult<List<MentorDto>>> GetAll()
        {
            return Ok(await _service.GetAllAsync());
        }

        [HttpGet("{id:int}")]
        public async Task<ActionResult<MentorDto>> GetById(int id)
        {
            var mentor = await _service.GetByIdAsync(id);
            if (mentor is null) return NotFound();
            return Ok(mentor);
        }

        [HttpPost("login")]
        public async Task<ActionResult<MentorDto>> Login([FromBody] MentorLoginDto dto)
        {
            var mentor = await _service.LoginOrCreateAsync(dto);
            return Ok(mentor);
        }
    }
}