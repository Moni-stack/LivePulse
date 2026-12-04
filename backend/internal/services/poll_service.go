package services

import (
	"context"
	"errors"
	"strings"
	"time"

	"livepulse/internal/models"
	"livepulse/internal/repositories"

	"go.mongodb.org/mongo-driver/v2/bson"
)

var (
	ErrInvalidPollTitle         = errors.New("poll title is required")
	ErrInvalidPollType          = errors.New("invalid poll type")
	ErrInvalidCreator           = errors.New("poll creator is required")
	ErrInvalidPollOptions       = errors.New("poll requires at least two options")
	ErrInvalidOption            = errors.New("poll options cannot be empty")
	ErrInvalidQuizCorrectAnswer = errors.New("each quiz question must have exactly one correct answer")
	ErrInvalidSurveyQuestions   = errors.New("survey requires at least one question")
	ErrInvalidSurveyQuestion    = errors.New("survey questions require an ID, text, and type")
	ErrInvalidPollQuestions     = errors.New("poll requires at least one question")
	ErrInvalidPollQuestion      = errors.New("each question requires text")
)

type PollService struct {
	repository *repositories.PollRepository
}

func NewPollService(repository *repositories.PollRepository) *PollService {
	return &PollService{repository: repository}
}

// CreatePoll validates and creates a new poll.
func (s *PollService) CreatePoll(
	ctx context.Context,
	poll *models.Poll,
) error {
	poll.Title = strings.TrimSpace(poll.Title)
	poll.CreatorID = strings.TrimSpace(poll.CreatorID)

	if poll.Title == "" {
		return ErrInvalidPollTitle
	}
	if poll.CreatorID == "" {
		return ErrInvalidCreator
	}
	if !isValidPollType(poll.Type) {
		return ErrInvalidPollType
	}

	switch poll.Type {
	case models.PollTypeMultipleChoice:
		if err := prepareQuestionBasedPoll(poll, false); err != nil {
			return err
		}

	case models.PollTypeQuiz:
		if err := prepareQuestionBasedPoll(poll, true); err != nil {
			return err
		}

	case models.PollTypeRanking:
		if err := preparePollOptions(poll.Options, false); err != nil {
			return err
		}

	case models.PollTypeSurvey:
		if len(poll.Questions) == 0 {
			return ErrInvalidSurveyQuestions
		}

		for i := range poll.Questions {
			question := &poll.Questions[i]

			question.ID = strings.TrimSpace(question.ID)
			question.Text = strings.TrimSpace(question.Text)
			question.Type = strings.TrimSpace(question.Type)

			if question.ID == "" {
				question.ID = bson.NewObjectID().Hex()
			}
			if question.Text == "" || question.Type == "" {
				return ErrInvalidSurveyQuestion
			}

			for j := range question.Options {
				question.Options[j].Text = strings.TrimSpace(question.Options[j].Text)
				if question.Options[j].Text == "" {
					return ErrInvalidOption
				}
				if question.Options[j].ID == "" {
					question.Options[j].ID = bson.NewObjectID().Hex()
				}
				question.Options[j].IsCorrect = false
			}
		}
	}

	now := time.Now().UTC()
	poll.ID = bson.NilObjectID
	poll.CreatedAt = now
	poll.UpdatedAt = now
	poll.IsActive = true

	return s.repository.Create(ctx, poll)
}

// prepareQuestionBasedPoll prepares Multiple Choice or Quiz questions.
func prepareQuestionBasedPoll(poll *models.Poll, isQuiz bool) error {
	// Backward compatibility: convert old single-question options
	// into a question if the client has not sent questions.
	if len(poll.Questions) == 0 && len(poll.Options) > 0 {
		poll.Questions = []models.PollQuestion{
			{
				ID:       bson.NewObjectID().Hex(),
				Text:     poll.Title,
				Required: true,
				Options:  poll.Options,
			},
		}
	}

	if len(poll.Questions) == 0 {
		return ErrInvalidPollQuestions
	}

	questionIDs := make(map[string]bool)

	for i := range poll.Questions {
		question := &poll.Questions[i]

		question.ID = strings.TrimSpace(question.ID)
		question.Text = strings.TrimSpace(question.Text)

		if question.Text == "" {
			return ErrInvalidPollQuestion
		}

		if question.ID == "" {
			question.ID = bson.NewObjectID().Hex()
		}
		if questionIDs[question.ID] {
			return ErrInvalidPollQuestion
		}
		questionIDs[question.ID] = true

		if err := preparePollOptions(question.Options, isQuiz); err != nil {
			return err
		}

		if isQuiz {
			correctAnswers := 0
			for _, option := range question.Options {
				if option.IsCorrect {
					correctAnswers++
				}
			}
			if correctAnswers != 1 {
				return ErrInvalidQuizCorrectAnswer
			}
		} else {
			for j := range question.Options {
				question.Options[j].IsCorrect = false
			}
		}

		question.Required = true
	}

	// New MCQ and Quiz polls use Questions as their source of truth.
	poll.Options = nil
	return nil
}

// preparePollOptions validates options and generates missing IDs.
func preparePollOptions(
	options []models.PollOption,
	allowCorrectAnswer bool,
) error {
	if len(options) < 2 {
		return ErrInvalidPollOptions
	}

	optionIDs := make(map[string]bool)

	for i := range options {
		options[i].Text = strings.TrimSpace(options[i].Text)

		if options[i].Text == "" {
			return ErrInvalidOption
		}
		if options[i].ID == "" {
			options[i].ID = bson.NewObjectID().Hex()
		}
		if optionIDs[options[i].ID] {
			return ErrInvalidOption
		}
		optionIDs[options[i].ID] = true

		if !allowCorrectAnswer {
			options[i].IsCorrect = false
		}
	}

	return nil
}

// GetPoll retrieves a poll by its ID.
func (s *PollService) GetPoll(
	ctx context.Context,
	id string,
) (*models.Poll, error) {
	objectID, err := bson.ObjectIDFromHex(id)
	if err != nil {
		return nil, errors.New("invalid poll ID")
	}
	return s.repository.FindByID(ctx, objectID)
}

// GetPollsByCreator retrieves all polls belonging to a creator.
func (s *PollService) GetPollsByCreator(
	ctx context.Context,
	creatorID string,
) ([]models.Poll, error) {
	creatorID = strings.TrimSpace(creatorID)
	if creatorID == "" {
		return nil, ErrInvalidCreator
	}
	return s.repository.FindByCreatorID(ctx, creatorID)
}

func isValidPollType(pollType models.PollType) bool {
	switch pollType {
	case models.PollTypeMultipleChoice,
		models.PollTypeWordCloud,
		models.PollTypeOpenText,
		models.PollTypeQAndA,
		models.PollTypeIdeas,
		models.PollTypeRanking,
		models.PollTypeRating,
		models.PollTypeQuiz,
		models.PollTypeSurvey:
		return true
	default:
		return false
	}
}
