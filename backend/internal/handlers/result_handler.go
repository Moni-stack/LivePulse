package handlers

import (
	"errors"
	"net/http"

	"livepulse/internal/services"

	"github.com/gin-gonic/gin"
)

type ResultHandler struct {
	resultService *services.ResultService
}

func NewResultHandler(resultService *services.ResultService) *ResultHandler {
	return &ResultHandler{
		resultService: resultService,
	}
}

// GetResults handles GET /api/polls/:id/results.
func (h *ResultHandler) GetResults(c *gin.Context) {
	ctx, cancel := newRequestContext(c)
	defer cancel()

	results, err := h.resultService.GetResults(
		ctx,
		c.Param("id"),
	)

	if err != nil {
		switch {
		case errors.Is(err, services.ErrInvalidResultsPollID):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, services.ErrResultsPollNotFound):
			c.JSON(http.StatusNotFound, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, services.ErrUnsupportedResults):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})

		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Failed to retrieve poll results",
			})
		}
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"results": results,
	})
}
