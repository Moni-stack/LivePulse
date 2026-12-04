package models

import (
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
)

// PollType defines the type of activity.
type PollType string

const (
	PollTypeMultipleChoice PollType = "multiple_choice"
	PollTypeWordCloud      PollType = "word_cloud"
	PollTypeOpenText       PollType = "open_text"
	PollTypeQAndA          PollType = "q_and_a"
	PollTypeIdeas          PollType = "ideas"
	PollTypeRanking        PollType = "ranking"
	PollTypeRating         PollType = "rating"
	PollTypeQuiz           PollType = "quiz"
	PollTypeSurvey         PollType = "survey"
)

// PollOption represents one selectable option.
type PollOption struct {
	ID        string `bson:"id" json:"id"`
	Text      string `bson:"text" json:"text"`
	Image     string `bson:"image,omitempty" json:"image,omitempty"`
	IsCorrect bool   `bson:"is_correct,omitempty" json:"is_correct,omitempty"`
}

// PollQuestion represents one question in a poll, quiz or survey.
type PollQuestion struct {
	ID       string       `bson:"id" json:"id"`
	Text     string       `bson:"text" json:"text"`
	Type     string       `bson:"type,omitempty" json:"type,omitempty"`
	Options  []PollOption `bson:"options,omitempty" json:"options,omitempty"`
	Required bool         `bson:"required" json:"required"`
}

// PollSettings stores poll configuration.
type PollSettings struct {
	AllowMultipleAnswers bool `bson:"allow_multiple_answers" json:"allow_multiple_answers"`
	ShowResults          bool `bson:"show_results" json:"show_results"`
	Anonymous            bool `bson:"anonymous" json:"anonymous"`
}

// Poll represents a poll or activity.
type Poll struct {
	ID          bson.ObjectID  `bson:"_id,omitempty" json:"id,omitempty"`
	Title       string         `bson:"title" json:"title"`
	Description string         `bson:"description,omitempty" json:"description,omitempty"`
	Type        PollType       `bson:"type" json:"type"`
	Options     []PollOption   `bson:"options,omitempty" json:"options,omitempty"`
	Questions   []PollQuestion `bson:"questions,omitempty" json:"questions,omitempty"`
	Image       string         `bson:"image,omitempty" json:"image,omitempty"`
	CreatorID   string         `bson:"creator_id" json:"creator_id"`
	Settings    PollSettings   `bson:"settings" json:"settings"`
	IsActive    bool           `bson:"is_active" json:"is_active"`
	CreatedAt   time.Time      `bson:"created_at" json:"created_at"`
	UpdatedAt   time.Time      `bson:"updated_at" json:"updated_at"`
	ExpiresAt   *time.Time     `bson:"expires_at,omitempty" json:"expires_at,omitempty"`
}
