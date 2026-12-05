package routes

import (
	"livepulse/internal/handlers"
	"livepulse/internal/middleware"
	"livepulse/internal/services"

	"github.com/gin-gonic/gin"
)

func RegisterPollRoutes(
	router *gin.Engine,
	pollHandler *handlers.PollHandler,
	voteHandler *handlers.VoteHandler,
	resultHandler *handlers.ResultHandler,
	realtimeHandler *handlers.RealtimeHandler,
	authService *services.AuthService,
) {
	api := router.Group("/api")

	// Public routes: participants do not need to log in.
	public := api.Group("")
    {
        public.GET("/polls/:id", pollHandler.GetPoll)
        public.POST("/polls/:id/votes", voteHandler.SubmitVote)

        // Public WebSocket: sends vote notifications only.
        public.GET("/polls/:id/ws", realtimeHandler.HandlePollUpdates)
    }

	// Protected routes: only authenticated hosts can access these.
	host := api.Group("")
	host.Use(middleware.RequireHost(authService))
	{
		host.POST("/polls", pollHandler.CreatePoll)

		// Existing API path is preserved.
		host.GET(
			"/polls/creator/:creatorId",
			pollHandler.GetPollsByCreator,
		)

		host.GET("/polls/:id/results", resultHandler.GetResults)

	}
}
