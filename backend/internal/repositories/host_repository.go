package repositories

import (
	"context"
	"fmt"
	"strings"

	"livepulse/internal/models"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type HostRepository struct {
	collection *mongo.Collection
}

// NewHostRepository creates a repository for host accounts.
func NewHostRepository(db *mongo.Database) *HostRepository {
	return &HostRepository{
		collection: db.Collection("hosts"),
	}
}

// EnsureUniqueEmailIndex prevents duplicate host email accounts.
func (r *HostRepository) EnsureUniqueEmailIndex(
	ctx context.Context,
) error {
	index := mongo.IndexModel{
		Keys: bson.D{
			{Key: "email", Value: 1},
		},
		Options: options.Index().SetUnique(true),
	}

	_, err := r.collection.Indexes().CreateOne(ctx, index)
	if err != nil {
		return fmt.Errorf("failed to create host email index: %w", err)
	}

	return nil
}

// Create saves a new host account.
func (r *HostRepository) Create(
	ctx context.Context,
	host *models.Host,
) error {
	host.Email = strings.ToLower(strings.TrimSpace(host.Email))

	result, err := r.collection.InsertOne(ctx, host)
	if err != nil {
		if mongo.IsDuplicateKeyError(err) {
			return fmt.Errorf("email is already registered: %w", err)
		}

		return fmt.Errorf("failed to create host: %w", err)
	}

	id, ok := result.InsertedID.(bson.ObjectID)
	if !ok {
		return fmt.Errorf("failed to retrieve host ID")
	}

	host.ID = id

	return nil
}

// FindByEmail retrieves a host using their email address.
func (r *HostRepository) FindByEmail(
	ctx context.Context,
	email string,
) (*models.Host, error) {
	var host models.Host

	email = strings.ToLower(strings.TrimSpace(email))

	err := r.collection.FindOne(
		ctx,
		bson.M{"email": email},
	).Decode(&host)

	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, nil
		}

		return nil, fmt.Errorf("failed to find host: %w", err)
	}

	return &host, nil
}
