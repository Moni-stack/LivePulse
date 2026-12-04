package repositories

import (
	"context"
	"fmt"

	"livepulse/internal/models"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type PollRepository struct {
	collection *mongo.Collection
}

func NewPollRepository(db *mongo.Database) *PollRepository {
	return &PollRepository{
		collection: db.Collection("polls"),
	}
}

// Create saves a new poll in MongoDB.
func (r *PollRepository) Create(
	ctx context.Context,
	poll *models.Poll,
) error {
	result, err := r.collection.InsertOne(ctx, poll)
	if err != nil {
		return fmt.Errorf("failed to create poll: %w", err)
	}

	id, ok := result.InsertedID.(bson.ObjectID)
	if !ok {
		return fmt.Errorf("failed to retrieve created poll ID")
	}

	poll.ID = id

	return nil
}

// FindByID retrieves a poll using its MongoDB ID.
func (r *PollRepository) FindByID(
	ctx context.Context,
	id bson.ObjectID,
) (*models.Poll, error) {
	var poll models.Poll

	err := r.collection.FindOne(
		ctx,
		bson.M{"_id": id},
	).Decode(&poll)

	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, nil
		}

		return nil, fmt.Errorf("failed to find poll: %w", err)
	}

	return &poll, nil
}

// FindByCreatorID retrieves all polls created by a specific creator.
func (r *PollRepository) FindByCreatorID(
	ctx context.Context,
	creatorID string,
) ([]models.Poll, error) {
	cursor, err := r.collection.Find(
		ctx,
		bson.M{"creator_id": creatorID},
		options.Find().SetSort(bson.D{
			{Key: "created_at", Value: -1},
		}),
	)

	if err != nil {
		return nil, fmt.Errorf("failed to find creator polls: %w", err)
	}

	defer cursor.Close(ctx)

	var polls []models.Poll

	if err := cursor.All(ctx, &polls); err != nil {
		return nil, fmt.Errorf("failed to decode creator polls: %w", err)
	}

	return polls, nil
}
