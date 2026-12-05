package handlers

import (
	"context"
	"log"
	"net/http"
	"time"
    "strings"

	"livepulse/internal/realtime"
	"livepulse/internal/services"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

const (
	websocketWriteWait = 10 * time.Second
	websocketPongWait  = 60 * time.Second
	websocketPingEvery = 50 * time.Second
)

// RealtimeHandler manages WebSocket connections for live poll updates.
type RealtimeHandler struct {
	pollService *services.PollService
	redisPubSub *realtime.RedisPubSub
	upgrader    websocket.Upgrader
}

// NewRealtimeHandler creates a new realtime handler.
func NewRealtimeHandler(
	pollService *services.PollService,
	redisPubSub *realtime.RedisPubSub,
) *RealtimeHandler {
	return &RealtimeHandler{
		pollService: pollService,
		redisPubSub: redisPubSub,
		upgrader: websocket.Upgrader{
			ReadBufferSize:  1024,
			WriteBufferSize: 1024,
			CheckOrigin: func(r *http.Request) bool {
				origin := r.Header.Get("Origin")
				
				log.Printf("WebSocket request origin: %q", origin)

                // Allow local development.
                if origin == "http://localhost:5173" ||
				   origin == "http://127.0.0.1:5173" {
                   return true
                }

                // Allow HTTPS deployments belonging to this Vercel project.
                return strings.HasPrefix(
                    origin,
                    "https://livepulse-",
                ) && strings.HasSuffix(
                    origin,
                    "-monisha-ss-projects.vercel.app",
                ) 
            }, 
		},
	}
}

// HandlePollUpdates handles GET /api/polls/:id/ws.
func (h *RealtimeHandler) HandlePollUpdates(c *gin.Context) {
	pollID := c.Param("id")

	// Verify that the poll exists before opening a WebSocket.
	ctx, cancel := context.WithTimeout(
		c.Request.Context(),
		5*time.Second,
	)

	poll, err := h.pollService.GetPoll(ctx, pollID)
	cancel()

	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Invalid poll ID",
		})
		return
	}

	if poll == nil {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "Poll not found",
		})
		return
	}

	// Keep the Redis subscription alive for the WebSocket connection.
	subscriptionCtx, subscriptionCancel := context.WithCancel(
		c.Request.Context(),
	)
	defer subscriptionCancel()

	pubsub, messages, err := h.redisPubSub.Subscribe(
		subscriptionCtx,
		pollID,
	)
	if err != nil {
		log.Printf("Failed to subscribe to poll %s: %v", pollID, err)

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to subscribe to poll updates",
		})
		return
	}
	defer pubsub.Close()

	// Upgrade the HTTP connection to WebSocket.
	conn, err := h.upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		log.Printf("WebSocket upgrade failed for poll %s: %v", pollID, err)
		return
	}
	defer conn.Close()

	log.Printf("WebSocket connected for poll %s", pollID)

	// Limit incoming messages and maintain the connection with pong responses.
	conn.SetReadLimit(512)
	_ = conn.SetReadDeadline(time.Now().Add(websocketPongWait))

	conn.SetPongHandler(func(string) error {
		return conn.SetReadDeadline(time.Now().Add(websocketPongWait))
	})

	// Read incoming messages so we can detect when the browser disconnects.
	clientDisconnected := make(chan struct{})

	go func() {
		defer close(clientDisconnected)

		for {
			if _, _, err := conn.ReadMessage(); err != nil {
				return
			}
		}
	}()

	ticker := time.NewTicker(websocketPingEvery)
	defer ticker.Stop()

	for {
		select {
		case message, ok := <-messages:
			if !ok {
				log.Printf("Redis subscription closed for poll %s", pollID)
				return
			}

			_ = conn.SetWriteDeadline(
				time.Now().Add(websocketWriteWait),
			)

			if err := conn.WriteMessage(
				websocket.TextMessage,
				[]byte(message.Payload),
			); err != nil {
				log.Printf("WebSocket write failed for poll %s: %v", pollID, err)
				return
			}

		case <-ticker.C:
			_ = conn.SetWriteDeadline(
				time.Now().Add(websocketWriteWait),
			)

			if err := conn.WriteMessage(
				websocket.PingMessage,
				nil,
			); err != nil {
				return
			}

		case <-clientDisconnected:
			log.Printf("WebSocket disconnected for poll %s", pollID)
			return

		case <-subscriptionCtx.Done():
			return
		}
	}
}
