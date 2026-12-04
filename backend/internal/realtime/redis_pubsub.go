package realtime

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

// PollEvent represents an event published for a poll.
type PollEvent struct {
	Type      string    `json:"type"`
	PollID    string    `json:"poll_id"`
	Timestamp time.Time `json:"timestamp"`
}

// RedisPubSub manages Redis publishing and subscriptions.
type RedisPubSub struct {
	client *redis.Client
}

// NewRedisPubSub creates a Redis Pub/Sub manager.
func NewRedisPubSub(client *redis.Client) *RedisPubSub {
	return &RedisPubSub{
		client: client,
	}
}

// channelName returns the Redis channel for a poll.
func channelName(pollID string) string {
	return fmt.Sprintf("poll:%s:updates", pollID)
}

// Publish sends a poll event to its Redis channel.
func (r *RedisPubSub) Publish(
	ctx context.Context,
	event PollEvent,
) error {
	if event.PollID == "" {
		return fmt.Errorf("poll ID is required")
	}

	if event.Type == "" {
		return fmt.Errorf("event type is required")
	}

	if event.Timestamp.IsZero() {
		event.Timestamp = time.Now().UTC()
	}

	message, err := json.Marshal(event)
	if err != nil {
		return fmt.Errorf("failed to encode poll event: %w", err)
	}

	err = r.client.Publish(
		ctx,
		channelName(event.PollID),
		message,
	).Err()

	if err != nil {
		return fmt.Errorf("failed to publish poll event: %w", err)
	}

	return nil
}

// Subscribe listens for updates from a particular poll.
func (r *RedisPubSub) Subscribe(
	ctx context.Context,
	pollID string,
) (*redis.PubSub, <-chan *redis.Message, error) {
	if pollID == "" {
		return nil, nil, fmt.Errorf("poll ID is required")
	}

	pubsub := r.client.Subscribe(ctx, channelName(pollID))

	// Confirm that Redis has registered the subscription.
	if _, err := pubsub.Receive(ctx); err != nil {
		_ = pubsub.Close()
		return nil, nil, fmt.Errorf("failed to subscribe to poll updates: %w", err)
	}

	return pubsub, pubsub.Channel(), nil
}
