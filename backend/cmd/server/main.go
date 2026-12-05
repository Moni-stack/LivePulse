package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"livepulse/internal/config"
	"livepulse/internal/database"
	"livepulse/internal/handlers"
	"livepulse/internal/realtime"
	"livepulse/internal/repositories"
	"livepulse/internal/routes"
	"livepulse/internal/services"

	"github.com/gin-gonic/gin"
)

func main() {
	cfg := config.Load()

	// Connect to MongoDB.
	mongoClient, mongoDB, err := database.ConnectMongo(cfg)
	if err != nil {
		log.Fatalf("MongoDB initialization failed: %v", err)
	}
	log.Printf("Connected to MongoDB database: %s", mongoDB.Name())

	// Connect to Redis.
	redisClient, err := database.ConnectRedis(cfg)
	if err != nil {
		_ = database.DisconnectMongo(mongoClient)
		log.Fatalf("Redis initialization failed: %v", err)
	}
	log.Println("Connected to Redis successfully")

	// Initialize repositories.
	pollRepository := repositories.NewPollRepository(mongoDB)
	voteRepository := repositories.NewVoteRepository(mongoDB)
	hostRepository := repositories.NewHostRepository(mongoDB)

	// Ensure duplicate-vote protection.
	indexCtx, indexCancel := context.WithTimeout(
		context.Background(),
		10*time.Second,
	)

	if err := voteRepository.EnsureUniqueIndex(indexCtx); err != nil {
		indexCancel()
		_ = database.DisconnectRedis(redisClient)
		_ = database.DisconnectMongo(mongoClient)
		log.Fatalf("Failed to initialize vote indexes: %v", err)
	}

	if err := hostRepository.EnsureUniqueEmailIndex(indexCtx); err != nil {
		indexCancel()
		_ = database.DisconnectRedis(redisClient)
		_ = database.DisconnectMongo(mongoClient)
		log.Fatalf("Failed to initialize host indexes: %v", err)
	}

	indexCancel()
	log.Println("Vote indexes initialized successfully")

	// Initialize Redis Pub/Sub.
	redisPubSub := realtime.NewRedisPubSub(redisClient)
	log.Println("Redis Pub/Sub initialized successfully")

	// Initialize authentication.
	authService := services.NewAuthService(
		hostRepository,
		cfg.AuthSecret,
	)

	// Initialize services.
	pollService := services.NewPollService(pollRepository)
	voteService := services.NewVoteService(
		voteRepository,
		pollRepository,
		redisPubSub,
	)
	resultService := services.NewResultService(pollRepository, voteRepository)

	// Initialize handlers.
	authHandler := handlers.NewAuthHandler(authService)
	pollHandler := handlers.NewPollHandler(pollService)
	voteHandler := handlers.NewVoteHandler(voteService)
	resultHandler := handlers.NewResultHandler(resultService)
	realtimeHandler := handlers.NewRealtimeHandler(
		pollService,
		redisPubSub,
	)

	// Initialize Gin.
	router := gin.Default()

	router.Use(corsMiddleware())

	// Host authentication routes.
	router.POST("/api/auth/signup", authHandler.Signup)
	router.POST("/api/auth/login", authHandler.Login)

	// Health check.
	router.GET("/health", func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(
			c.Request.Context(),
			3*time.Second,
		)
		defer cancel()

		mongoStatus := "healthy"
		redisStatus := "healthy"

		if err := mongoClient.Ping(ctx, nil); err != nil {
			mongoStatus = "unhealthy"
		}

		if err := redisClient.Ping(ctx).Err(); err != nil {
			redisStatus = "unhealthy"
		}

		status := "healthy"
		httpStatus := http.StatusOK

		if mongoStatus != "healthy" || redisStatus != "healthy" {
			status = "unhealthy"
			httpStatus = http.StatusServiceUnavailable
		}

		c.JSON(httpStatus, gin.H{
			"status":  status,
			"service": "LivePulse API",
			"dependencies": gin.H{
				"mongodb": mongoStatus,
				"redis":   redisStatus,
			},
		})
	})

	// Register API routes.
	routes.RegisterPollRoutes(
		router,
		pollHandler,
		voteHandler,
		resultHandler,
		realtimeHandler,
		authService,
	)

	server := &http.Server{
		Addr:    ":" + cfg.ServerPort,
		Handler: router,
	}

	serverErrors := make(chan error, 1)

	go func() {
		log.Printf("LivePulse API starting on port %s", cfg.ServerPort)
		serverErrors <- server.ListenAndServe()
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)

	select {
	case err := <-serverErrors:
		if !errors.Is(err, http.ErrServerClosed) {
			log.Printf("HTTP server error: %v", err)
		}
	case <-stop:
		log.Println("Shutdown signal received")
	}

	shutdownCtx, cancel := context.WithTimeout(
		context.Background(),
		10*time.Second,
	)
	defer cancel()

	if err := server.Shutdown(shutdownCtx); err != nil {
		log.Printf("HTTP server shutdown error: %v", err)
	}

	if err := database.DisconnectRedis(redisClient); err != nil {
		log.Printf("Redis disconnect error: %v", err)
	}

	if err := database.DisconnectMongo(mongoClient); err != nil {
		log.Printf("MongoDB disconnect error: %v", err)
	}

	log.Println("LivePulse API stopped")
}

func corsMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		origin := c.GetHeader("Origin")

		// Requests without an Origin header are not browser CORS requests.
		if origin == "" {
			c.Next()
			return
		}

		allowed := origin == "http://localhost:5173"

		// Allow the configured production frontend URL.
		frontendURL := strings.TrimRight(os.Getenv("FRONTEND_URL"), "/")
		if frontendURL != "" && origin == frontendURL {
			allowed = true
		}

		// Allow LivePulse Vercel deployment and production domains.
		parsedOrigin, err := url.Parse(origin)
		if err == nil && parsedOrigin.Scheme == "https" {
			host := parsedOrigin.Hostname()

			if host == "livepulse.vercel.app" ||
				(strings.HasPrefix(host, "livepulse-") &&
					strings.HasSuffix(host, ".vercel.app")) {
				allowed = true
			}
		}

		if !allowed {
			c.AbortWithStatus(http.StatusForbidden)
			return
		}

		c.Header("Access-Control-Allow-Origin", origin)
		c.Header("Vary", "Origin")
		c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		c.Header("Access-Control-Allow-Headers", "Origin, Content-Type, Accept, Authorization")
		c.Header("Access-Control-Max-Age", "86400")

		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}

		c.Next()
	}
}
