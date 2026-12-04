package models

import (
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
)

// Vote represents one participant's response to a poll.
type Vote struct {
	ID     bson.ObjectID `bson:"_id,omitempty" json:"id,omitempty"`
	PollID bson.ObjectID `bson:"poll_id" json:"poll_id"`

	// Legacy single-question answers.
	OptionIDs []string `bson:"option_ids,omitempty" json:"option_ids,omitempty"`

	// Answers for multi-question Multiple Choice and Quiz polls.
	// Each question ID maps to its selected option IDs.
	QuestionAnswers map[string][]string `bson:"question_answers,omitempty" json:"question_answers,omitempty"`

	// Quiz scoring information.
	IsCorrect *bool `bson:"is_correct,omitempty" json:"is_correct,omitempty"`
	Score     int   `bson:"score,omitempty" json:"score,omitempty"`

	// Text responses for word clouds, open text, Q&A and ideas.
	ResponseText string `bson:"response_text,omitempty" json:"response_text,omitempty"`

	// Numeric response for rating polls.
	Rating *int `bson:"rating,omitempty" json:"rating,omitempty"`

	// Ordered option IDs for ranking polls.
	Ranking []string `bson:"ranking,omitempty" json:"ranking,omitempty"`

	// Flexible answers for surveys.
	Answers map[string]any `bson:"answers,omitempty" json:"answers,omitempty"`

	ParticipantID string    `bson:"participant_id" json:"participant_id"`
	CreatedAt     time.Time `bson:"created_at" json:"created_at"`
}
