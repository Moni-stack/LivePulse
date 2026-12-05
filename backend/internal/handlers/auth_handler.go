package handlers

import (
	"errors"
	"net/http"

	"livepulse/internal/services"

	"github.com/gin-gonic/gin"
)

type AuthHandler struct {
	authService *services.AuthService
}

func NewAuthHandler(authService *services.AuthService) *AuthHandler {
	return &AuthHandler{
		authService: authService,
	}
}

// SignupRequest represents host registration details.
type SignupRequest struct {
	Name     string `json:"name" binding:"required"`
	Email    string `json:"email" binding:"required"`
	Password string `json:"password" binding:"required"`
}

// LoginRequest represents host login details.
type LoginRequest struct {
	Email    string `json:"email" binding:"required"`
	Password string `json:"password" binding:"required"`
}

// Signup handles POST /api/auth/signup.
func (h *AuthHandler) Signup(c *gin.Context) {
	var request SignupRequest

	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Name, email and password are required",
		})
		return
	}

	ctx, cancel := newRequestContext(c)
	defer cancel()

	response, err := h.authService.Signup(
		ctx,
		request.Name,
		request.Email,
		request.Password,
	)

	if err != nil {
		switch {
		case errors.Is(err, services.ErrInvalidHostName),
			errors.Is(err, services.ErrInvalidHostEmail),
			errors.Is(err, services.ErrInvalidHostPassword):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, services.ErrEmailAlreadyRegistered):
			c.JSON(http.StatusConflict, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, services.ErrAuthNotConfigured):
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Authentication is not configured",
			})

		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Failed to register host",
			})
		}
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"message": "Host registered successfully",
		"host":    response.Host,
		"token":   response.Token,
	})
}

// Login handles POST /api/auth/login.
func (h *AuthHandler) Login(c *gin.Context) {
	var request LoginRequest

	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Email and password are required",
		})
		return
	}

	ctx, cancel := newRequestContext(c)
	defer cancel()

	response, err := h.authService.Login(
		ctx,
		request.Email,
		request.Password,
	)

	if err != nil {
		switch {
		case errors.Is(err, services.ErrInvalidCredentials):
			c.JSON(http.StatusUnauthorized, gin.H{
				"error": "Invalid email or password",
			})

		case errors.Is(err, services.ErrAuthNotConfigured):
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Authentication is not configured",
			})

		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Login failed",
			})
		}
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "Login successful",
		"host":    response.Host,
		"token":   response.Token,
	})
}
