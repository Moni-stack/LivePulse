package handlers

import (
	"errors"
	"log"
	"net/http"

	"livepulse/internal/models"
	"livepulse/internal/services"

	"github.com/gin-gonic/gin"
)

type VoteHandler struct {
	voteService *services.VoteService
}

func NewVoteHandler(voteService *services.VoteService) *VoteHandler {
	return &VoteHandler{
		voteService: voteService,
	}
}

type SubmitVoteRequest struct {
	ParticipantID  string              `json:"participant_id" binding:"required"`
	OptionIDs      []string            `json:"option_ids"`
	QuestionAnswers map[string][]string `json:"question_answers"`
	ResponseText   string              `json:"response_text"`
	Rating         *int                `json:"rating"`
	Ranking        []string            `json:"ranking"`
	Answers        map[string]any      `json:"answers"`
}

// SubmitVote handles POST /api/polls/:id/votes.
func (h *VoteHandler) SubmitVote(c *gin.Context) {
	var request SubmitVoteRequest

	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "A valid participant ID and response are required",
		})
		return
	}

	response := &models.Vote{
		OptionIDs:       request.OptionIDs,
		QuestionAnswers: request.QuestionAnswers,
		ResponseText:    request.ResponseText,
		Rating:           request.Rating,
		Ranking:          request.Ranking,
		Answers:          request.Answers,
	}

	ctx, cancel := newRequestContext(c)
	defer cancel()

	vote, err := h.voteService.SubmitResponse(
		ctx,
		c.Param("id"),
		request.ParticipantID,
		response,
	)

	if err != nil {
		// Print the actual error in the backend terminal for debugging.
		log.Printf("Vote submission failed: poll_id=%s participant_id=%s error=%v",
			c.Param("id"),
			request.ParticipantID,
			err,
		)

		switch {
		case errors.Is(err, services.ErrInvalidVotePollID),
			errors.Is(err, services.ErrInvalidParticipant),
			errors.Is(err, services.ErrInvalidVoteOptions),
			errors.Is(err, services.ErrInvalidVoteOption),
			errors.Is(err, services.ErrMultipleAnswersOff),
			errors.Is(err, services.ErrInvalidResponseText),
			errors.Is(err, services.ErrInvalidRating),
			errors.Is(err, services.ErrInvalidRanking),
			errors.Is(err, services.ErrInvalidSurveyAnswers),
			errors.Is(err, services.ErrInvalidQuizAnswerKey),
			errors.Is(err, services.ErrQuizRequiresSingleAnswer):

			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, services.ErrPollNotFound):
			c.JSON(http.StatusNotFound, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, services.ErrPollInactive),
			errors.Is(err, services.ErrPollExpired),
			errors.Is(err, services.ErrAlreadyVoted):

			c.JSON(http.StatusConflict, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, services.ErrPollNotVoteable):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})

		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Failed to submit response",
			})
		}

		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"message": "Response submitted successfully",
		"vote":    vote,
	})
}
