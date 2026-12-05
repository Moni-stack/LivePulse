package middleware

import (
	"net/http"
	"strings"

	"livepulse/internal/services"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/v2/bson"
)

// RequireHost verifies the JWT before allowing access to host-only routes.
func RequireHost(authService *services.AuthService) gin.HandlerFunc {
	return func(c *gin.Context) {

		// Read the Authorization header.
		authHeader := c.GetHeader("Authorization")

		if authHeader == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error": "Authentication required",
			})
			return
		}

		// Expected format: Bearer <token>
		parts := strings.Fields(authHeader)

		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error": "Invalid authorization header",
			})
			return
		}

		// Validate the JWT.
		claims, err := authService.ValidateToken(parts[1])

		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error": "Invalid or expired authentication token",
			})
			return
		}

		// Ensure the token contains a valid MongoDB host ID.
		hostID := claims.Subject

		if _, err := bson.ObjectIDFromHex(hostID); err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error": "Invalid host identity",
			})
			return
		}

		// Make authenticated host information available to handlers.
		c.Set("hostID", hostID)
		c.Set("hostEmail", claims.Email)
		c.Set("hostName", claims.Name)

		// Continue to the requested handler.
		c.Next()
	}
}
