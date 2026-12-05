package handlers

import (
	"context"
	"errors"
	"net/http"
	"time"

	"livepulse/internal/models"
	"livepulse/internal/services"

	"github.com/gin-gonic/gin"
)

type PollHandler struct {
	pollService *services.PollService
}

func NewPollHandler(pollService *services.PollService) *PollHandler {
	return &PollHandler{
		pollService: pollService,
	}
}

// CreatePoll handles POST /api/polls.
func (h *PollHandler) CreatePoll(c *gin.Context) {
	var poll models.Poll

	if err := c.ShouldBindJSON(&poll); err != nil {
		hostID := c.GetString("hostID")
		if hostID == "" {
			c.JSON(http.StatusUnauthorized, gin.H{
				"error": "Host authentication required",
			})
			return
		}
		
		poll.CreatorID = hostID
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Invalid request body",
		})
		return
	}

	ctx, cancel := newRequestContext(c)
	defer cancel()

	if err := h.pollService.CreatePoll(ctx, &poll); err != nil {
		status := http.StatusBadRequest

		switch {
		case errors.Is(err, services.ErrInvalidPollTitle),
			errors.Is(err, services.ErrInvalidPollType),
			errors.Is(err, services.ErrInvalidCreator),
			errors.Is(err, services.ErrInvalidPollOptions),
			errors.Is(err, services.ErrInvalidOption),
			errors.Is(err, services.ErrInvalidQuizCorrectAnswer),
			errors.Is(err, services.ErrInvalidSurveyQuestions),
			errors.Is(err, services.ErrInvalidSurveyQuestion):
			status = http.StatusBadRequest
		default:
			status = http.StatusInternalServerError
		}

		c.JSON(status, gin.H{
			"error": err.Error(),
		})
		return
	}

	hideCorrectAnswers(&poll)

	c.JSON(http.StatusCreated, gin.H{
		"message": "Poll created successfully",
		"poll":    poll,
	})
}

// GetPoll handles GET /api/polls/:id.
func (h *PollHandler) GetPoll(c *gin.Context) {
	pollID := c.Param("id")

	ctx, cancel := newRequestContext(c)
	defer cancel()

	poll, err := h.pollService.GetPoll(ctx, pollID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	if poll == nil {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "Poll not found",
		})
		return
	}

	hideCorrectAnswers(poll)

	c.JSON(http.StatusOK, gin.H{
		"poll": poll,
	})
}

// GetPollsByCreator handles GET /api/polls/creator/:creatorId.
func (h *PollHandler) GetPollsByCreator(c *gin.Context) {
	hostID := c.GetString("hostID")
	creatorID := c.Param("creatorId")

    if hostID == "" {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "Host authentication required",
        })
        return
    }

    if creatorID != hostID {
        c.JSON(http.StatusForbidden, gin.H{
            "error": "You cannot access another host's polls",
        })
        return
    }
	ctx, cancel := newRequestContext(c)
	defer cancel()

	polls, err := h.pollService.GetPollsByCreator(ctx, creatorID)
	if err != nil {
		status := http.StatusInternalServerError

		if errors.Is(err, services.ErrInvalidCreator) {
			status = http.StatusBadRequest
		}

		c.JSON(status, gin.H{
			"error": err.Error(),
		})
		return
	}

	for i := range polls {
		hideCorrectAnswers(&polls[i])
	}

	c.JSON(http.StatusOK, gin.H{
		"polls": polls,
		"count": len(polls),
	})
}

// hideCorrectAnswers removes answer-key information from poll responses.
func hideCorrectAnswers(poll *models.Poll) {
	for i := range poll.Options {
		poll.Options[i].IsCorrect = false
	}

	for i := range poll.Questions {
		for j := range poll.Questions[i].Options {
			poll.Questions[i].Options[j].IsCorrect = false
		}
	}
}

func newRequestContext(c *gin.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(c.Request.Context(), 5*time.Second)
}
