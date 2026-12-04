package repositories

import (
	"context"
	"fmt"

	"livepulse/internal/models"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type VoteRepository struct {
	collection *mongo.Collection
}

func NewVoteRepository(db *mongo.Database) *VoteRepository {
	return &VoteRepository{
		collection: db.Collection("votes"),
	}
}

// EnsureUniqueIndex prevents a participant from voting twice in one poll.
func (r *VoteRepository) EnsureUniqueIndex(ctx context.Context) error {
	index := mongo.IndexModel{
		Keys: bson.D{
			{Key: "poll_id", Value: 1},
			{Key: "participant_id", Value: 1},
		},
		Options: options.Index().SetUnique(true),
	}

	_, err := r.collection.Indexes().CreateOne(ctx, index)
	if err != nil {
		return fmt.Errorf("failed to create unique vote index: %w", err)
	}

	return nil
}

// Create saves a participant's vote.
func (r *VoteRepository) Create(
    ctx context.Context,
    vote *models.Vote,
) error {
    result, err := r.collection.InsertOne(ctx, vote)
    if err != nil {
        if mongo.IsDuplicateKeyError(err) {
            return fmt.Errorf("participant has already voted: %w", err)
        }

        return fmt.Errorf("failed to save vote: %w", err)
    }

    id, ok := result.InsertedID.(bson.ObjectID)
    if !ok {
        return fmt.Errorf("failed to retrieve created vote ID")
    }

    vote.ID = id
    return nil
}

// FindByParticipant checks whether a participant has voted in a poll.
func (r *VoteRepository) FindByParticipant(
	ctx context.Context,
	pollID bson.ObjectID,
	participantID string,
) (*models.Vote, error) {
	var vote models.Vote

	err := r.collection.FindOne(ctx, bson.M{
		"poll_id":        pollID,
		"participant_id": participantID,
	}).Decode(&vote)

	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, nil
		}

		return nil, fmt.Errorf("failed to find participant vote: %w", err)
	}

	return &vote, nil
}

// FindByPoll retrieves all votes for a poll.
func (r *VoteRepository) FindByPoll(
	ctx context.Context,
	pollID bson.ObjectID,
) ([]models.Vote, error) {
	cursor, err := r.collection.Find(ctx, bson.M{
		"poll_id": pollID,
	})
	if err != nil {
		return nil, fmt.Errorf("failed to retrieve poll votes: %w", err)
	}
	defer cursor.Close(ctx)

	var votes []models.Vote

	if err := cursor.All(ctx, &votes); err != nil {
		return nil, fmt.Errorf("failed to decode poll votes: %w", err)
	}

	return votes, nil
}
