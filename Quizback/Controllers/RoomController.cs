using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Query;
using Quizback.Aplication.DTOs.Multiplayer;
using Quizback.Infrastructure.AppDbContext;
using System.Security.Claims;

namespace Quizback.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class RoomsController : ControllerBase
    {
        private readonly AppDbContext _db;

        public RoomsController(AppDbContext db)
        {
            _db = db;
        }

        // POST: api/rooms
        [HttpPost]
        public async Task<IActionResult> Create([FromBody] CreateRoomRequest dto)
        {
            // If you need the performing user, you can still read it here:
            var idClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("sub")?.Value;
            int? userId = int.TryParse(idClaim, out var uid) ? uid : null; // currently unused

            var model = new Quizback.Domain.Entities.Multiplayer.Room
            {
                Name = dto.Name,
                QuizId = dto.QuizId,
                QuizTitle = dto.QuizTitle,
                StartAt = dto.StartAt,
                CreatedAt = DateTime.UtcNow
            };

            _db.Rooms.Add(model);
            await _db.SaveChangesAsync();

            var created = new RoomResponse
            {
                Id = model.Id,
                Name = model.Name,
                QuizId = model.QuizId,
                QuizTitle = model.QuizTitle,
                StartAt = model.StartAt,
                CreatedAt = model.CreatedAt
            };

            return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
        }

        // GET: api/rooms/{id}
        [HttpGet("{id:int}")]
        public async Task<IActionResult> Get(int id)
        {
            var model = await _db.Rooms.FindAsync(id);
            if (model == null) return NotFound();

            var room = new RoomResponse
            {
                Id = model.Id,
                Name = model.Name,
                QuizId = model.QuizId,
                QuizTitle = model.QuizTitle,
                StartAt = model.StartAt,
                CreatedAt = model.CreatedAt
            };

            return Ok(room);
        }

        // GET: api/rooms
   
        [HttpGet]
        public async Task<IActionResult> GetAll()
        {

            var rooms = await _db.Rooms
                .Where(r => !r.IsOcuppied) // <-- hide occupied
                .Select(model => new RoomResponse
                {
                    Id = model.Id,
                    Name = model.Name,
                    QuizId = model.QuizId,
                    QuizTitle = model.QuizTitle,
                    StartAt = model.StartAt,
                    CreatedAt = model.CreatedAt
                })
                .ToListAsync();

            return Ok(new { data = rooms, message = "Rooms retrieved successfully." });

            
        }

    }
}
