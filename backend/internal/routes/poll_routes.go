package routes

import (
	"livepulse/internal/handlers"

	"github.com/gin-gonic/gin"
)

func RegisterPollRoutes(
	router *gin.Engine,
	pollHandler *handlers.PollHandler,
	voteHandler *handlers.VoteHandler,
	resultHandler *handlers.ResultHandler,
	realtimeHandler *handlers.RealtimeHandler,
) {
	api := router.Group("/api")
	{
		api.POST("/polls", pollHandler.CreatePoll)

		// Retrieve all polls belonging to a creator.
		api.GET("/polls/creator/:creatorId", pollHandler.GetPollsByCreator)

		api.GET("/polls/:id", pollHandler.GetPoll)
		api.POST("/polls/:id/votes", voteHandler.SubmitVote)
		api.GET("/polls/:id/results", resultHandler.GetResults)

		// WebSocket connection for live poll updates.
		api.GET("/polls/:id/ws", realtimeHandler.HandlePollUpdates)
	}
}
