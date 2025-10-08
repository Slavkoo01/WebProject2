using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Quizback.Aplication.Multiplayer;
using Quizback.Aplication.Services;
using Quizback.Aplication.Services.Interfaces;
using Quizback.Infrastructure.AppDbContext;
using Quizback.Security;
using System.Security.Claims;
using System.Text;

var builder = WebApplication.CreateBuilder(args);
AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);
var secret = builder.Configuration["Jwt:SecretKey"];
var issuer = builder.Configuration["Jwt:Issuer"];
var audience = builder.Configuration["Jwt:Audience"];
var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));

builder.Services.AddControllers();

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("Default")));


builder.Services.AddScoped<TokenProvider>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IQuizService, QuizService>();
builder.Services.AddScoped<IQuestionService, QuestionService>();
builder.Services.AddScoped<IQuizAttemptService, QuizAttemptService>();
builder.Services.AddScoped<IUserService, UserService>();
builder.Services.AddSingleton<IRoomService, RoomService>();
//builder.Services.AddScoped<IRoomService, RoomService>();

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.RequireHttpsMetadata = false;
        options.SaveToken = true;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = issuer,
            ValidateAudience = true,
            ValidAudience = audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = key,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1),
            RoleClaimType = ClaimTypes.Role
        };

        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = ctx =>
            {
                Console.WriteLine("OnMessageReceived Authorization: " + ctx.Request.Headers["Authorization"].ToString());
                return Task.CompletedTask;
            },
            OnTokenValidated = ctx =>
            {
                Console.WriteLine("OnTokenValidated. Claims: " + string.Join(", ", ctx.Principal.Claims.Select(c => $"{c.Type}={c.Value}")));
                return Task.CompletedTask;
            },
            OnAuthenticationFailed = ctx =>
            {
                Console.WriteLine("OnAuthenticationFailed: " + ctx.Exception?.Message);
                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddEndpointsApiExplorer();

builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "QuizHub API", Version = "v1" });

    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.ApiKey,
        Scheme = "Bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Enter your JWT token like this: Bearer {your token}"
    });

    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend",
        policy => policy.WithOrigins("http://localhost:5173", "https://localhost:5173")
                        .AllowAnyMethod()
                        .AllowAnyHeader()
                        .AllowCredentials());
});

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    //app.UseSwagger();
    //app.UseSwaggerUI();
}



// WebSockets middleware prije auth ako želiš primati konekcije bez standardne HTTP auth.
// Ako želiš autorizaciju pri ws-u, treba dodatno parsirati token iz query string-a u handleru.
var webSocketOptions = new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(120) };
app.UseWebSockets(webSocketOptions);

// Middleware za /ws — pri kreiranju WebSocketHandler prosledimo RequestDelegate.
// Problem koji si imao: 'next' unutar app.Use lambda je Func<Task>, ne RequestDelegate.
// Rešavamo to omotavanjem u RequestDelegate koji ignoriše HttpContext.
app.Use(async (context, next) =>
{
    if (context.Request.Path == "/ws")
    {
        // omotaj 'next' (Func<Task>) u RequestDelegate
        RequestDelegate rd = _ => next();
        var handler = new WebSocketHandler(rd, app.Services.GetRequiredService<IRoomService>());
        await handler.InvokeAsync(context);
    }
    else
    {
        await next();
    }
});

app.UseRouting();

app.UseHttpsRedirection();

// koristimo nazvanu CORS politiku
app.UseCors("Frontend");

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
