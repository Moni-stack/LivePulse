package services

import (
	"context"
	"errors"
	"log"
	"strings"
	"time"

	"livepulse/internal/models"
	"livepulse/internal/realtime"
	"livepulse/internal/repositories"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
)

var (
	ErrInvalidVotePollID        = errors.New("invalid poll ID")
	ErrInvalidParticipant       = errors.New("participant ID is required")
	ErrPollNotFound             = errors.New("poll not found")
	ErrPollInactive             = errors.New("poll is not active")
	ErrPollExpired              = errors.New("poll has expired")
	ErrPollNotVoteable          = errors.New("this poll type does not support voting yet")
	ErrInvalidVoteOptions       = errors.New("at least one option must be selected")
	ErrInvalidVoteOption        = errors.New("one or more selected options are invalid")
	ErrMultipleAnswersOff       = errors.New("this poll does not allow multiple answers")
	ErrAlreadyVoted             = errors.New("participant has already voted")
	ErrInvalidResponseText      = errors.New("a text response is required")
	ErrInvalidRating            = errors.New("rating must be between 1 and 5")
	ErrInvalidRanking           = errors.New("ranking must contain every poll option exactly once")
	ErrInvalidSurveyAnswers     = errors.New("survey answers are required")
	ErrInvalidQuizAnswerKey     = errors.New("quiz must have exactly one correct answer configured")
	ErrQuizRequiresSingleAnswer = errors.New("quiz participants must select exactly one answer")
	ErrInvalidQuestionAnswers   = errors.New("every question must have a valid answer")
)

type VoteService struct {
	voteRepository *repositories.VoteRepository
	pollRepository *repositories.PollRepository
	redisPubSub    *realtime.RedisPubSub
}

func NewVoteService(
	voteRepository *repositories.VoteRepository,
	pollRepository *repositories.PollRepository,
	redisPubSub *realtime.RedisPubSub,
) *VoteService {
	return &VoteService{
		voteRepository: voteRepository,
		pollRepository: pollRepository,
		redisPubSub:    redisPubSub,
	}
}

// SubmitVote preserves compatibility with the existing multiple-choice handler.
func (s *VoteService) SubmitVote(
	ctx context.Context,
	pollID string,
	participantID string,
	optionIDs []string,
) (*models.Vote, error) {
	return s.SubmitResponse(ctx, pollID, participantID, &models.Vote{
		OptionIDs: optionIDs,
	})
}

// SubmitResponse validates and saves a response according to the poll type.
func (s *VoteService) SubmitResponse(
	ctx context.Context,
	pollID string,
	participantID string,
	response *models.Vote,
) (*models.Vote, error) {
	objectID, err := bson.ObjectIDFromHex(pollID)
	if err != nil {
		return nil, ErrInvalidVotePollID
	}

	participantID = strings.TrimSpace(participantID)
	if participantID == "" {
		return nil, ErrInvalidParticipant
	}
	if response == nil {
		return nil, ErrInvalidVoteOptions
	}

	poll, err := s.pollRepository.FindByID(ctx, objectID)
	if err != nil {
		return nil, err
	}
	if poll == nil {
		return nil, ErrPollNotFound
	}
	if !poll.IsActive {
		return nil, ErrPollInactive
	}
	if poll.ExpiresAt != nil && time.Now().UTC().After(*poll.ExpiresAt) {
		return nil, ErrPollExpired
	}

	// Never trust scoring information sent by the participant.
	response.IsCorrect = nil
	response.Score = 0

	switch poll.Type {
	case models.PollTypeMultipleChoice:
		if len(poll.Questions) > 0 {
			if err := validateQuestionAnswers(poll, response); err != nil {
				return nil, err
			}
		} else {
			// Compatibility with older polls stored using poll.Options.
			if err := validateSelectedOptions(poll, response.OptionIDs); err != nil {
				return nil, err
			}
			if !poll.Settings.AllowMultipleAnswers && len(response.OptionIDs) > 1 {
				return nil, ErrMultipleAnswersOff
			}
		}

	case models.PollTypeQuiz:
		if len(poll.Questions) > 0 {
			score, allCorrect, err := evaluateQuestionAnswers(poll, response)
			if err != nil {
				return nil, err
			}
			response.Score = score
			response.IsCorrect = &allCorrect
		} else {
			// Compatibility with older single-question quizzes.
			if err := validateSelectedOptions(poll, response.OptionIDs); err != nil {
				return nil, err
			}
			if len(response.OptionIDs) != 1 {
				return nil, ErrQuizRequiresSingleAnswer
			}
			isCorrect, err := evaluateQuizAnswer(poll, response.OptionIDs[0])
			if err != nil {
				return nil, err
			}
			response.IsCorrect = &isCorrect
			if isCorrect {
				response.Score = 1
			}
		}

	case models.PollTypeWordCloud:
		response.ResponseText = strings.TrimSpace(response.ResponseText)
		if response.ResponseText == "" || len([]rune(response.ResponseText)) > 80 {
			return nil, ErrInvalidResponseText
		}

	case models.PollTypeOpenText, models.PollTypeQAndA, models.PollTypeIdeas:
		response.ResponseText = strings.TrimSpace(response.ResponseText)
		if response.ResponseText == "" || len([]rune(response.ResponseText)) > 5000 {
			return nil, ErrInvalidResponseText
		}

	case models.PollTypeRating:
		if response.Rating == nil || *response.Rating < 1 || *response.Rating > 5 {
			return nil, ErrInvalidRating
		}

	case models.PollTypeRanking:
		if err := validateRanking(poll, response.Ranking); err != nil {
			return nil, err
		}

	case models.PollTypeSurvey:
		if len(response.Answers) == 0 {
			return nil, ErrInvalidSurveyAnswers
		}
		for questionID := range response.Answers {
			if strings.TrimSpace(questionID) == "" {
				return nil, ErrInvalidSurveyAnswers
			}
		}

	default:
		return nil, ErrPollNotVoteable
	}

	// Enforce one response per participant per poll.
	existingVote, err := s.voteRepository.FindByParticipant(
		ctx,
		objectID,
		participantID,
	)
	if err != nil {
		return nil, err
	}
	if existingVote != nil {
		return nil, ErrAlreadyVoted
	}

	response.ID = bson.NilObjectID
	response.PollID = objectID
	response.ParticipantID = participantID
	response.CreatedAt = time.Now().UTC()

	if err := s.voteRepository.Create(ctx, response); err != nil {
		if mongo.IsDuplicateKeyError(err) {
			return nil, ErrAlreadyVoted
		}
		return nil, err
	}

	event := realtime.PollEvent{
		Type:      "vote_submitted",
		PollID:    objectID.Hex(),
		Timestamp: time.Now().UTC(),
	}

	if err := s.redisPubSub.Publish(ctx, event); err != nil {
		log.Printf("WARNING: failed to publish vote event: %v", err)
	}

	return response, nil
}

// validateQuestionAnswers validates answers for a multi-question MCQ.
func validateQuestionAnswers(
	poll *models.Poll,
	response *models.Vote,
) error {
	if len(response.QuestionAnswers) != len(poll.Questions) {
		return ErrInvalidQuestionAnswers
	}

	for _, question := range poll.Questions {
		selected, exists := response.QuestionAnswers[question.ID]
		if !exists || len(selected) == 0 {
			return ErrInvalidQuestionAnswers
		}
		if err := validateQuestionOptionIDs(question, selected); err != nil {
			return err
		}
		if !poll.Settings.AllowMultipleAnswers && len(selected) > 1 {
			return ErrMultipleAnswersOff
		}
	}

	for questionID := range response.QuestionAnswers {
		found := false
		for _, question := range poll.Questions {
			if question.ID == questionID {
				found = true
				break
			}
		}
		if !found {
			return ErrInvalidQuestionAnswers
		}
	}

	return nil
}

// evaluateQuestionAnswers validates and scores a multi-question Quiz.
func evaluateQuestionAnswers(
	poll *models.Poll,
	response *models.Vote,
) (int, bool, error) {
	if len(response.QuestionAnswers) != len(poll.Questions) {
		return 0, false, ErrInvalidQuestionAnswers
	}

	score := 0

	for _, question := range poll.Questions {
		selected, exists := response.QuestionAnswers[question.ID]
		if !exists || len(selected) != 1 {
			return 0, false, ErrQuizRequiresSingleAnswer
		}

		if err := validateQuestionOptionIDs(question, selected); err != nil {
			return 0, false, err
		}

		correctOptionID := ""
		correctCount := 0

		for _, option := range question.Options {
			if option.IsCorrect {
				correctOptionID = option.ID
				correctCount++
			}
		}

		if correctCount != 1 {
			return 0, false, ErrInvalidQuizAnswerKey
		}

		if selected[0] == correctOptionID {
			score++
		}
	}

	for questionID := range response.QuestionAnswers {
		found := false
		for _, question := range poll.Questions {
			if question.ID == questionID {
				found = true
				break
			}
		}
		if !found {
			return 0, false, ErrInvalidQuestionAnswers
		}
	}

	return score, score == len(poll.Questions), nil
}

// validateQuestionOptionIDs checks that selected IDs belong to one question.
func validateQuestionOptionIDs(
	question models.PollQuestion,
	selectedIDs []string,
) error {
	if len(selectedIDs) == 0 {
		return ErrInvalidVoteOptions
	}

	valid := make(map[string]bool)
	for _, option := range question.Options {
		valid[option.ID] = true
	}

	seen := make(map[string]bool)
	for _, id := range selectedIDs {
		if !valid[id] || seen[id] {
			return ErrInvalidVoteOption
		}
		seen[id] = true
	}

	return nil
}

// evaluateQuizAnswer supports older single-question quizzes.
func evaluateQuizAnswer(
	poll *models.Poll,
	selectedOptionID string,
) (bool, error) {
	correctOptionID := ""
	correctCount := 0

	for _, option := range poll.Options {
		if option.IsCorrect {
			correctOptionID = option.ID
			correctCount++
		}
	}

	if correctCount != 1 {
		return false, ErrInvalidQuizAnswerKey
	}

	return selectedOptionID == correctOptionID, nil
}

func validateSelectedOptions(poll *models.Poll, optionIDs []string) error {
	if len(optionIDs) == 0 {
		return ErrInvalidVoteOptions
	}

	validOptions := make(map[string]bool)
	for _, option := range poll.Options {
		validOptions[option.ID] = true
	}

	seenOptions := make(map[string]bool)
	for _, optionID := range optionIDs {
		if !validOptions[optionID] || seenOptions[optionID] {
			return ErrInvalidVoteOption
		}
		seenOptions[optionID] = true
	}

	return nil
}

func validateRanking(poll *models.Poll, ranking []string) error {
	if len(ranking) != len(poll.Options) {
		return ErrInvalidRanking
	}

	validOptions := make(map[string]bool)
	for _, option := range poll.Options {
		validOptions[option.ID] = true
	}

	seenOptions := make(map[string]bool)
	for _, optionID := range ranking {
		if !validOptions[optionID] || seenOptions[optionID] {
			return ErrInvalidRanking
		}
		seenOptions[optionID] = true
	}

	return nil
}
