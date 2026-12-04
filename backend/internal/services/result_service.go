package services

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strings"

	"livepulse/internal/models"
	"livepulse/internal/repositories"

	"go.mongodb.org/mongo-driver/v2/bson"
)

var (
	ErrInvalidResultsPollID = errors.New("invalid poll ID")
	ErrResultsPollNotFound  = errors.New("poll not found")
	ErrUnsupportedResults   = errors.New("results are not supported for this poll type yet")
)

// OptionResult represents the count for one poll option.
type OptionResult struct {
	OptionID   string `json:"option_id"`
	OptionText string `json:"option_text"`
	VoteCount  int    `json:"vote_count"`
}

// QuizResults contains quiz scoring statistics.
type QuizResults struct {
	CorrectAnswers   int     `json:"correct_answers"`
	IncorrectAnswers int     `json:"incorrect_answers"`
	Accuracy         float64 `json:"accuracy"`
	TotalScore       int     `json:"total_score"`
}

// QuestionResult contains aggregated results for one question.
type QuestionResult struct {
	QuestionID   string         `json:"question_id"`
	QuestionText string         `json:"question_text"`
	Options      []OptionResult `json:"options"`
	Quiz         *QuizResults   `json:"quiz,omitempty"`
}

// TextResponse represents a submitted text response.
type TextResponse struct {
	Text string `json:"text"`
}

// WordCount represents a word and its frequency.
type WordCount struct {
	Word  string `json:"word"`
	Count int    `json:"count"`
}

// RatingCount represents the number of responses for a rating.
type RatingCount struct {
	Rating int `json:"rating"`
	Count  int `json:"count"`
}

// RatingResults contains rating statistics.
type RatingResults struct {
	Average      float64       `json:"average"`
	Distribution []RatingCount `json:"distribution"`
}

// RankingResult represents the average position of an option.
type RankingResult struct {
	OptionID        string  `json:"option_id"`
	OptionText      string  `json:"option_text"`
	AveragePosition float64 `json:"average_position"`
	RankedCount     int     `json:"ranked_count"`
}

// SurveyAnswerCount represents the frequency of a survey answer.
type SurveyAnswerCount struct {
	Answer string `json:"answer"`
	Count  int    `json:"count"`
}

// SurveyQuestionResult groups answers by question ID.
type SurveyQuestionResult struct {
	QuestionID string              `json:"question_id"`
	Answers    []SurveyAnswerCount `json:"answers"`
}

// PollResults contains aggregated results for a poll.
type PollResults struct {
	PollID          string                 `json:"poll_id"`
	Title           string                 `json:"title"`
	Type            models.PollType        `json:"type"`
	TotalVotes      int                    `json:"total_votes"`
	Options         []OptionResult         `json:"options,omitempty"`
	QuestionResults []QuestionResult       `json:"question_results,omitempty"`
	Quiz            *QuizResults           `json:"quiz,omitempty"`
	TextResponses   []TextResponse         `json:"text_responses,omitempty"`
	WordCloud       []WordCount            `json:"word_cloud,omitempty"`
	Rating          *RatingResults         `json:"rating,omitempty"`
	Ranking         []RankingResult        `json:"ranking,omitempty"`
	SurveyAnswers   []SurveyQuestionResult `json:"survey_answers,omitempty"`
}

// ResultService calculates poll results.
type ResultService struct {
	pollRepository *repositories.PollRepository
	voteRepository *repositories.VoteRepository
}

func NewResultService(
	pollRepository *repositories.PollRepository,
	voteRepository *repositories.VoteRepository,
) *ResultService {
	return &ResultService{
		pollRepository: pollRepository,
		voteRepository: voteRepository,
	}
}

// GetResults retrieves and aggregates results for a poll.
func (s *ResultService) GetResults(
	ctx context.Context,
	pollID string,
) (*PollResults, error) {
	objectID, err := bson.ObjectIDFromHex(pollID)
	if err != nil {
		return nil, ErrInvalidResultsPollID
	}

	poll, err := s.pollRepository.FindByID(ctx, objectID)
	if err != nil {
		return nil, err
	}

	if poll == nil {
		return nil, ErrResultsPollNotFound
	}

	votes, err := s.voteRepository.FindByPoll(ctx, objectID)
	if err != nil {
		return nil, err
	}

	results := &PollResults{
		PollID:     poll.ID.Hex(),
		Title:      poll.Title,
		Type:       poll.Type,
		TotalVotes: len(votes),
	}

	switch poll.Type {
	case models.PollTypeMultipleChoice:
		if len(poll.Questions) > 0 {
			aggregateQuestionResults(poll, votes, results, false)
		} else {
			aggregateOptions(poll, votes, results)
		}

	case models.PollTypeQuiz:
		if len(poll.Questions) > 0 {
			aggregateQuestionResults(poll, votes, results, true)
		} else {
			aggregateOptions(poll, votes, results)
			aggregateQuizResults(votes, results)
		}

	case models.PollTypeWordCloud:
		aggregateWordCloud(votes, results)

	case models.PollTypeOpenText,
		models.PollTypeQAndA,
		models.PollTypeIdeas:
		aggregateTextResponses(votes, results)

	case models.PollTypeRating:
		aggregateRatings(votes, results)

	case models.PollTypeRanking:
		aggregateRanking(poll, votes, results)

	case models.PollTypeSurvey:
		aggregateSurveyAnswers(votes, results)

	default:
		return nil, ErrUnsupportedResults
	}

	return results, nil
}

// aggregateQuestionResults calculates results separately for each
// question in a multiple-choice poll or quiz.
func aggregateQuestionResults(
	poll *models.Poll,
	votes []models.Vote,
	results *PollResults,
	isQuiz bool,
) {
	results.QuestionResults = make(
		[]QuestionResult,
		0,
		len(poll.Questions),
	)

	overallQuiz := &QuizResults{}

	for _, question := range poll.Questions {
		questionResult := QuestionResult{
			QuestionID:   question.ID,
			QuestionText: question.Text,
			Options:      make([]OptionResult, 0, len(question.Options)),
		}

		optionIndexes := make(map[string]int)
		correctOptionIDs := make(map[string]bool)

		for _, option := range question.Options {
			optionIndexes[option.ID] = len(questionResult.Options)

			questionResult.Options = append(
				questionResult.Options,
				OptionResult{
					OptionID:   option.ID,
					OptionText: option.Text,
				},
			)

			if option.IsCorrect {
				correctOptionIDs[option.ID] = true
			}
		}

		questionQuiz := &QuizResults{}

		for _, vote := range votes {
			selectedOptions := vote.QuestionAnswers[question.ID]

			if len(selectedOptions) == 0 {
				continue
			}

			answerIsCorrect := len(selectedOptions) == 1 &&
				correctOptionIDs[selectedOptions[0]]

			for _, optionID := range selectedOptions {
				if index, exists := optionIndexes[optionID]; exists {
					questionResult.Options[index].VoteCount++
				}
			}

			if isQuiz {
				if answerIsCorrect {
					questionQuiz.CorrectAnswers++
					questionQuiz.TotalScore++

					overallQuiz.CorrectAnswers++
					overallQuiz.TotalScore++
				} else {
					questionQuiz.IncorrectAnswers++
					overallQuiz.IncorrectAnswers++
				}
			}
		}

		if isQuiz {
			attempts := questionQuiz.CorrectAnswers +
				questionQuiz.IncorrectAnswers

			if attempts > 0 {
				questionQuiz.Accuracy = float64(
					questionQuiz.CorrectAnswers,
				) / float64(attempts) * 100
			}

			questionResult.Quiz = questionQuiz
		}

		results.QuestionResults = append(
			results.QuestionResults,
			questionResult,
		)
	}

	if isQuiz {
		totalAttempts := overallQuiz.CorrectAnswers +
			overallQuiz.IncorrectAnswers

		if totalAttempts > 0 {
			overallQuiz.Accuracy = float64(
				overallQuiz.CorrectAnswers,
			) / float64(totalAttempts) * 100
		}

		results.Quiz = overallQuiz
	}
}

// aggregateOptions supports older polls that store options directly
// instead of using the Questions field.
func aggregateOptions(
	poll *models.Poll,
	votes []models.Vote,
	results *PollResults,
) {
	optionIndexes := make(map[string]int)

	results.Options = make([]OptionResult, 0, len(poll.Options))

	for _, option := range poll.Options {
		optionIndexes[option.ID] = len(results.Options)

		results.Options = append(results.Options, OptionResult{
			OptionID:   option.ID,
			OptionText: option.Text,
		})
	}

	for _, vote := range votes {
		for _, optionID := range vote.OptionIDs {
			if index, exists := optionIndexes[optionID]; exists {
				results.Options[index].VoteCount++
			}
		}
	}
}

// aggregateQuizResults calculates statistics for older single-question quizzes.
func aggregateQuizResults(
	votes []models.Vote,
	results *PollResults,
) {
	quizResults := &QuizResults{}

	for _, vote := range votes {
		if vote.IsCorrect != nil && *vote.IsCorrect {
			quizResults.CorrectAnswers++
		} else {
			quizResults.IncorrectAnswers++
		}

		quizResults.TotalScore += vote.Score
	}

	if results.TotalVotes > 0 {
		quizResults.Accuracy = float64(
			quizResults.CorrectAnswers,
		) / float64(results.TotalVotes) * 100
	}

	results.Quiz = quizResults
}

// aggregateTextResponses collects open-text, Q&A and idea submissions.
func aggregateTextResponses(
	votes []models.Vote,
	results *PollResults,
) {
	results.TextResponses = make([]TextResponse, 0, len(votes))

	for _, vote := range votes {
		if strings.TrimSpace(vote.ResponseText) == "" {
			continue
		}

		results.TextResponses = append(results.TextResponses, TextResponse{
			Text: vote.ResponseText,
		})
	}
}

// aggregateWordCloud counts individual words.
func aggregateWordCloud(
	votes []models.Vote,
	results *PollResults,
) {
	wordCounts := make(map[string]int)

	for _, vote := range votes {
		words := strings.Fields(strings.ToLower(vote.ResponseText))

		for _, word := range words {
			word = strings.Trim(word, ".,!?;:\"'()[]{}")

			if word != "" {
				wordCounts[word]++
			}
		}
	}

	results.WordCloud = make([]WordCount, 0, len(wordCounts))

	for word, count := range wordCounts {
		results.WordCloud = append(results.WordCloud, WordCount{
			Word:  word,
			Count: count,
		})
	}

	sort.Slice(results.WordCloud, func(i, j int) bool {
		if results.WordCloud[i].Count == results.WordCloud[j].Count {
			return results.WordCloud[i].Word < results.WordCloud[j].Word
		}
		return results.WordCloud[i].Count > results.WordCloud[j].Count
	})
}

// aggregateRatings calculates the average and rating distribution.
func aggregateRatings(
	votes []models.Vote,
	results *PollResults,
) {
	distribution := make(map[int]int)
	totalRating := 0
	validRatings := 0

	for _, vote := range votes {
		if vote.Rating == nil || *vote.Rating < 1 || *vote.Rating > 5 {
			continue
		}

		distribution[*vote.Rating]++
		totalRating += *vote.Rating
		validRatings++
	}

	ratingResults := &RatingResults{
		Distribution: make([]RatingCount, 0, 5),
	}

	for rating := 1; rating <= 5; rating++ {
		ratingResults.Distribution = append(
			ratingResults.Distribution,
			RatingCount{
				Rating: rating,
				Count:  distribution[rating],
			},
		)
	}

	if validRatings > 0 {
		ratingResults.Average = float64(totalRating) /
			float64(validRatings)
	}

	results.Rating = ratingResults
}

// aggregateRanking calculates each option's average ranking position.
func aggregateRanking(
	poll *models.Poll,
	votes []models.Vote,
	results *PollResults,
) {
	type rankingTotal struct {
		sum   int
		count int
	}

	totals := make(map[string]rankingTotal)

	for _, vote := range votes {
		for position, optionID := range vote.Ranking {
			total := totals[optionID]
			total.sum += position + 1
			total.count++
			totals[optionID] = total
		}
	}

	results.Ranking = make([]RankingResult, 0, len(poll.Options))

	for _, option := range poll.Options {
		total := totals[option.ID]

		result := RankingResult{
			OptionID:    option.ID,
			OptionText:  option.Text,
			RankedCount: total.count,
		}

		if total.count > 0 {
			result.AveragePosition = float64(total.sum) /
				float64(total.count)
		}

		results.Ranking = append(results.Ranking, result)
	}

	sort.SliceStable(results.Ranking, func(i, j int) bool {
		left := results.Ranking[i]
		right := results.Ranking[j]

		if left.RankedCount == 0 {
			return false
		}
		if right.RankedCount == 0 {
			return true
		}

		return left.AveragePosition < right.AveragePosition
	})
}

// aggregateSurveyAnswers groups submitted answers by question ID.
func aggregateSurveyAnswers(
	votes []models.Vote,
	results *PollResults,
) {
	questionAnswers := make(map[string]map[string]int)

	for _, vote := range votes {
		for questionID, answer := range vote.Answers {
			questionID = strings.TrimSpace(questionID)
			if questionID == "" {
				continue
			}

			encoded, err := json.Marshal(answer)
			if err != nil {
				continue
			}

			answerText := string(encoded)

			if questionAnswers[questionID] == nil {
				questionAnswers[questionID] = make(map[string]int)
			}

			questionAnswers[questionID][answerText]++
		}
	}

	results.SurveyAnswers = make(
		[]SurveyQuestionResult,
		0,
		len(questionAnswers),
	)

	questionIDs := make([]string, 0, len(questionAnswers))

	for questionID := range questionAnswers {
		questionIDs = append(questionIDs, questionID)
	}

	sort.Strings(questionIDs)

	for _, questionID := range questionIDs {
		answerCounts := make([]SurveyAnswerCount, 0)

		for answer, count := range questionAnswers[questionID] {
			answerCounts = append(answerCounts, SurveyAnswerCount{
				Answer: answer,
				Count:  count,
			})
		}

		sort.Slice(answerCounts, func(i, j int) bool {
			if answerCounts[i].Count == answerCounts[j].Count {
				return answerCounts[i].Answer < answerCounts[j].Answer
			}
			return answerCounts[i].Count > answerCounts[j].Count
		})

		results.SurveyAnswers = append(
			results.SurveyAnswers,
			SurveyQuestionResult{
				QuestionID: questionID,
				Answers:    answerCounts,
			},
		)
	}
}
