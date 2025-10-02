using Microsoft.AspNetCore.Mvc;

namespace Quizback.Controllers
{
    public class AuthController : Controller
    {
        public IActionResult Index()
        {
            return View();
        }
    }
}
