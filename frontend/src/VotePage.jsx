import { useEffect, useMemo, useState } from 'react'
import { Icon, Logo } from './Icons'
import './VotePage.css'

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || ''
).replace(/\/$/, '')

function getParticipantId(pollId) {
  const storageKey = `livepulse-participant-${pollId}`

  try {
    let participantId = localStorage.getItem(storageKey)

    if (!participantId) {
      participantId =
        globalThis.crypto?.randomUUID?.() ??
        `participant-${Date.now()}-${Math.random().toString(36).slice(2)}`

      localStorage.setItem(storageKey, participantId)
    }

    return participantId
  } catch {
    return `participant-${Date.now()}-${Math.random().toString(36).slice(2)}`
  }
}

const ACTIVITY_NAMES = {
  multiple_choice: 'Multiple Choice',
  quiz: 'Quiz',
  word_cloud: 'Word Cloud',
  open_text: 'Open Text',
  q_and_a: 'Audience Q&A',
  ideas: 'Ideas',
  ranking: 'Ranking',
  rating: 'Rating',
  survey: 'Survey',
}

const SURVEY_QUESTION_TYPES = {
  multiple_choice: 'Multiple Choice',
  word_cloud: 'Word Cloud',
  checkboxes: 'Checkboxes',
  rating: 'Rating (1–5)',
  short_text: 'Short Text',
}

function VotePage({ pollId }) {
  const [poll, setPoll] = useState(null)

  // Multiple Choice and Quiz answers are stored separately by question ID.
  // Example: { questionId1: ['optionId1'], questionId2: ['optionId2'] }
  const [questionAnswers, setQuestionAnswers] = useState({})

  const [responseText, setResponseText] = useState('')
  const [rating, setRating] = useState(0)
  const [ranking, setRanking] = useState([])
  const [surveyAnswers, setSurveyAnswers] = useState({})

  const participantId = useMemo(
    () => getParticipantId(pollId),
    [pollId],
  )

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [quizResult, setQuizResult] = useState(null)
  const [error, setError] = useState('')
  const [ratingHover, setRatingHover] = useState(0)

  // Load poll
  useEffect(() => {
    let isActive = true

    async function loadPoll() {
      setLoading(true)
      setError('')
      setPoll(null)
      setSubmitted(false)
      setQuestionAnswers({})
      setResponseText('')
      setRating(0)
      setSurveyAnswers({})
      setQuizResult(null)

      try {
        const response = await fetch(`${API_BASE_URL}/api/polls/${pollId}`)
        if (!response.ok) {
          if (response.status === 404) {
            throw new Error('This poll could not be found.')
          }

          throw new Error('Unable to load this poll. Please try again.')
        }

        const data = await response.json()
        const loadedPoll = data.poll

        if (!loadedPoll) {
          throw new Error('The poll response was incomplete.')
        }

        if (isActive) {
          setPoll(loadedPoll)

          setRanking(
            (loadedPoll.options || []).map((option) => option.id),
          )
        }
      } catch (err) {
        if (isActive) {
          setError(err.message || 'Unable to load this poll.')
        }
      } finally {
        if (isActive) {
          setLoading(false)
        }
      }
    }

    loadPoll()

    return () => {
      isActive = false
    }
  }, [pollId])

  // Activity types
  const pollType = poll?.type

  const isMultipleChoice = pollType === 'multiple_choice'
  const isQuiz = pollType === 'quiz'
  const isQuestionBased = isMultipleChoice || isQuiz

  const isWordCloud = pollType === 'word_cloud'
  const isSurvey = pollType === 'survey'
  const isRating = pollType === 'rating'
  const isRanking = pollType === 'ranking'

  const isTextActivity = [
    'open_text',
    'q_and_a',
    'ideas',
  ].includes(pollType)

  const activityName = ACTIVITY_NAMES[pollType] || 'Audience Poll'

  const allowMultiple =
    isMultipleChoice
      ? poll?.settings?.allow_multiple_answers ?? false
      : false

  const isActive = poll?.is_active !== false

  const isExpired = poll?.expires_at
    ? new Date(poll.expires_at).getTime() <= Date.now()
    : false

  const pollUnavailable = !isActive || isExpired

  // New question-based structure, with legacy options fallback.
  const activityQuestions = useMemo(() => {
    if (!isQuestionBased || !poll) return []

    if (Array.isArray(poll.questions) && poll.questions.length > 0) {
      return poll.questions
    }

    if (Array.isArray(poll.options) && poll.options.length > 0) {
      return [
        {
          id: 'legacy-question',
          text: poll.title,
          type: pollType,
          options: poll.options,
        },
      ]
    }

    return []
  }, [isQuestionBased, poll, pollType])

  // Update an MCQ or Quiz answer.
  function toggleQuestionOption(questionId, optionId) {
    if (submitting || submitted || pollUnavailable) return

    setError('')

    setQuestionAnswers((current) => {
      const existing = current[questionId] || []

      let next

      if (isQuiz || !allowMultiple) {
        next = existing.includes(optionId) ? [] : [optionId]
      } else {
        next = existing.includes(optionId)
          ? existing.filter((id) => id !== optionId)
          : [...existing, optionId]
      }

      return {
        ...current,
        [questionId]: next,
      }
    })
  }

  // Update Survey answers
  function updateSurveyAnswer(questionId, value) {
    setSurveyAnswers((current) => ({
      ...current,
      [questionId]: value,
    }))

    setError('')
  }

  // Survey checkbox selection
  function toggleSurveyCheckbox(questionId, optionId) {
    const current = Array.isArray(surveyAnswers[questionId])
      ? surveyAnswers[questionId]
      : []

    const next = current.includes(optionId)
      ? current.filter((id) => id !== optionId)
      : [...current, optionId]

    updateSurveyAnswer(questionId, next)
  }

  // Ranking: move an option up or down
  function moveRankingItem(index, direction) {
    const nextIndex = index + direction

    if (nextIndex < 0 || nextIndex >= ranking.length) return

    setRanking((current) => {
      const next = [...current]

      ;[next[index], next[nextIndex]] = [
        next[nextIndex],
        next[index],
      ]

      return next
    })

    setError('')
  }

  // Validate Multiple Choice and Quiz answers
  function validateQuestionAnswers() {
    if (activityQuestions.length === 0) {
      setError('This activity does not contain any questions.')
      return false
    }

    for (let index = 0; index < activityQuestions.length; index++) {
      const question = activityQuestions[index]
      const selected = questionAnswers[question.id] || []
      const questionName = question.text || `Question ${index + 1}`

      if (selected.length === 0) {
        setError(`Please answer: ${questionName}`)
        return false
      }

      if (isQuiz && selected.length !== 1) {
        setError(`Please select one answer for: ${questionName}`)
        return false
      }

      if (isMultipleChoice && !allowMultiple && selected.length !== 1) {
        setError(`Please select one answer for: ${questionName}`)
        return false
      }

      const validOptionIds = (question.options || []).map(
        (option) => option.id,
      )

      if (selected.some((id) => !validOptionIds.includes(id))) {
        setError(`An invalid option was selected for: ${questionName}`)
        return false
      }
    }

    return true
  }

  // Validate Survey before submission
  function validateSurvey() {
    const questions = poll.questions || []

    if (questions.length === 0) {
      setError('This survey does not contain any questions.')
      return false
    }

    for (const question of questions) {
      const answer = surveyAnswers[question.id]

      const hasAnswer = Array.isArray(answer)
        ? answer.length > 0
        : answer !== undefined &&
          answer !== null &&
          String(answer).trim() !== ''

      if (question.required && !hasAnswer) {
        setError(`Please answer: ${question.text}`)
        return false
      }

      if (!hasAnswer) continue

      if (
        question.type === 'rating' &&
        (Number(answer) < 1 || Number(answer) > 5)
      ) {
        setError(
          `Please give a rating from 1 to 5 for: ${question.text}`,
        )
        return false
      }

      if (
        question.type === 'short_text' &&
        String(answer).length > 250
      ) {
        setError(
          `Your answer for "${question.text}" must be 250 characters or fewer.`,
        )
        return false
      }

      if (
        question.type === 'word_cloud' &&
        String(answer).length > 80
      ) {
        setError(
          `Your answer for "${question.text}" must be 80 characters or fewer.`,
        )
        return false
      }
    }

    return true
  }

  // Submit response
  async function handleSubmit(event) {
    event.preventDefault()

    if (!poll || submitting || submitted || pollUnavailable) return

    let votePayload = {}

    // Multiple Choice and Quiz
    if (isQuestionBased) {
      if (!validateQuestionAnswers()) return

      votePayload = {
        question_answers: questionAnswers,
      }
    }

    // Survey
    else if (isSurvey) {
      if (!validateSurvey()) return

      votePayload = {
        answers: surveyAnswers,
      }
    }

    // Word Cloud, Open Text, Q&A and Ideas
    else if (isWordCloud || isTextActivity) {
      if (!responseText.trim()) {
        setError(
          isWordCloud
            ? 'Please enter a word or phrase.'
            : 'Please enter your response.',
        )
        return
      }

      const maxLength = isWordCloud ? 80 : 5000

      if (responseText.trim().length > maxLength) {
        setError(
          `Your response must be ${maxLength} characters or fewer.`,
        )
        return
      }

      votePayload = {
        response_text: responseText.trim(),
      }
    }

    // Rating
    else if (isRating) {
      if (rating < 1 || rating > 5) {
        setError('Please select a rating from 1 to 5.')
        return
      }

      votePayload = {
        rating,
      }
    }

    // Ranking
    else if (isRanking) {
      const optionIds = (poll.options || []).map(
        (option) => option.id,
      )

      if (
        ranking.length !== optionIds.length ||
        optionIds.some((id) => !ranking.includes(id))
      ) {
        setError('Please rank every option before submitting.')
        return
      }

      votePayload = {
        ranking,
      }
    }

    setSubmitting(true)
    setError('')

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/polls/${pollId}/votes`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            participant_id: participantId,
            ...votePayload,
          }),
        },
      )

      const data = await response.json()

      if (!response.ok) {
        if (response.status === 409) {
          setError('You have already submitted a response.')
        } else if (response.status === 404) {
          setError('This poll could not be found.')
        } else {
          setError(
            data.error ||
              'Unable to submit your response. Please try again.',
          )
        }

        return
      }

      // Quiz feedback
      if (isQuiz) {
        setQuizResult({
          isCorrect: data.vote?.is_correct === true,
          score: data.vote?.score ?? 0,
        })
      }

      setSubmitted(true)
    } catch {
      setError(
        'Could not connect to LivePulse. Please check your connection.',
      )
    } finally {
      setSubmitting(false)
    }
  }
 
  // Rating input shared by normal Rating and Survey Rating questions
  function renderRatingInput(
    value,
    onChange,
    disabled = false,
    label = 'Your rating',
  ) {
    const ratingLabels = [
      'Poor',
      'Fair',
      'Good',
      'Very Good',
      'Excellent',
    ]

    const ratingDescriptions = [
      'Not a great experience',
      'Could be better',
      'It was okay',
      'Really enjoyed it',
      'Absolutely loved it!',
    ]

    const activeRating = ratingHover || Number(value)

    return (
      <div
        className="vote-rating-wrapper"
        onMouseLeave={() => setRatingHover(0)}
      >
        <div
          className="vote-rating-control"
          role="radiogroup"
          aria-label={label}
        >
          {ratingLabels.map((ratingLabel, index) => {
            const number = index + 1
            const isSelected = Number(value) === number
            const isHighlighted = number <= activeRating

            return (
              <button
                key={number}
                type="button"
                className={`vote-rating-button ${
                  isHighlighted ? 'highlighted' : ''
                } ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  onChange(number)
                  setRatingHover(0)
                }}
                onMouseEnter={() => setRatingHover(number)}
                onFocus={() => setRatingHover(number)}
                onBlur={() => setRatingHover(0)}
                disabled={disabled}
                role="radio"
                aria-label={`${number} out of 5: ${ratingLabel}`}
                aria-checked={isSelected}
              >
                <span className="vote-rating-star">★</span>
                <span className="vote-rating-number">
                  {number}
                </span>
              </button>
            )
          })}
        </div>

        <div className="vote-rating-feedback" aria-live="polite">
          {value ? (
            <>
              <div className="vote-rating-feedback-score">
                <span className="vote-rating-feedback-star">★</span>
                <strong>{value}.0</strong>
                <span>/ 5</span>
              </div>

              <div className="vote-rating-feedback-text">
                <strong>{ratingLabels[Number(value) - 1]}</strong>
                <span>
                  {ratingDescriptions[Number(value) - 1]}
                </span>
              </div>
            </>
          ) : (
            <div className="vote-rating-placeholder">
              <span>Select a star to rate your experience</span>
            </div>
          )}
        </div>

        <div className="vote-rating-scale">
          <span>Not satisfied</span>
          <span>Extremely satisfied</span>
        </div>
      </div>
    )
  }

  // Render an individual Multiple Choice or Quiz question
  function renderActivityQuestion(question, index) {
    const selected = questionAnswers[question.id] || []
    const options = question.options || []

    return (
      <section
        className="vote-survey-question"
        key={question.id || index}
      >
        <div className="vote-survey-question-heading">
          <span className="vote-option-number">
            {String(index + 1).padStart(2, '0')}
          </span>

          <div>
            <h3>{question.text}</h3>

            <span className="vote-survey-type">
              {isQuiz ? 'Quiz question' : 'Multiple Choice'}

              {isMultipleChoice && allowMultiple && (
                <span className="vote-required">
                  {' '}· Select all that apply
                </span>
              )}

              {isQuiz && (
                <span className="vote-required">
                  {' '}· Choose one answer
                </span>
              )}
            </span>
          </div>
        </div>

        <div className="vote-options">
          {options.map((option, optionIndex) => {
            const isSelected = selected.includes(option.id)

            return (
              <button
                type="button"
                key={option.id || optionIndex}
                className={`vote-option ${
                  isSelected ? 'selected' : ''
                }`}
                onClick={() =>
                  toggleQuestionOption(question.id, option.id)
                }
                aria-pressed={isSelected}
                disabled={submitting}
              >
                <span className="vote-option-number">
                  {String(optionIndex + 1).padStart(2, '0')}
                </span>

                {option.image && (
                  <img
                    className="vote-option-image"
                    src={option.image}
                    alt=""
                  />
                )}

                <span className="vote-option-text">
                  {option.text}
                </span>

                <span className="vote-option-indicator">
                  {isSelected && (
                    <Icon
                      name="check"
                      size={15}
                      strokeWidth={3}
                    />
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </section>
    )
  }

  // Render an individual Survey question
  function renderSurveyQuestion(question, index) {
    const answer = surveyAnswers[question.id]
    const questionType = question.type
    const options = question.options || []

    return (
      <section
        className="vote-survey-question"
        key={question.id || index}
      >
        <div className="vote-survey-question-heading">
          <span className="vote-option-number">
            {String(index + 1).padStart(2, '0')}
          </span>

          <div>
            <h3>{question.text}</h3>

            <span className="vote-survey-type">
              {SURVEY_QUESTION_TYPES[questionType] || questionType}

              {question.required && (
                <span className="vote-required">
                  {' '}· Required
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Survey: Multiple Choice */}
        {questionType === 'multiple_choice' && (
          <div className="vote-options">
            {options.map((option, optionIndex) => (
              <button
                type="button"
                key={option.id || optionIndex}
                className={`vote-option ${
                  answer === option.id ? 'selected' : ''
                }`}
                onClick={() =>
                  updateSurveyAnswer(question.id, option.id)
                }
                disabled={submitting}
                aria-pressed={answer === option.id}
              >
                <span className="vote-option-number">
                  {String(optionIndex + 1).padStart(2, '0')}
                </span>

                <span className="vote-option-text">
                  {option.text}
                </span>

                <span className="vote-option-indicator">
                  {answer === option.id && (
                    <Icon name="check" size={15} strokeWidth={3} />
                  )}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Survey: Checkboxes */}
        {questionType === 'checkboxes' && (
          <div className="vote-options">
            {options.map((option, optionIndex) => {
              const checked =
                Array.isArray(answer) &&
                answer.includes(option.id)

              return (
                <button
                  type="button"
                  key={option.id || optionIndex}
                  className={`vote-option ${
                    checked ? 'selected' : ''
                  }`}
                  onClick={() =>
                    toggleSurveyCheckbox(question.id, option.id)
                  }
                  disabled={submitting}
                  aria-pressed={checked}
                >
                  <span className="vote-option-number">
                    {String(optionIndex + 1).padStart(2, '0')}
                  </span>

                  <span className="vote-option-text">
                    {option.text}
                  </span>

                  <span className="vote-option-indicator">
                    {checked && (
                      <Icon name="check" size={15} strokeWidth={3} />
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        {/* Survey: Word Cloud */}
        {questionType === 'word_cloud' && (
          <div className="vote-wordcloud-field">
            <textarea
              className="vote-wordcloud-input"
              value={answer ?? ''}
              onChange={(event) =>
                updateSurveyAnswer(
                  question.id,
                  event.target.value.slice(0, 80),
                )
              }
              placeholder="Enter one word or a short phrase..."
              maxLength={80}
              rows={2}
              disabled={submitting}
              aria-label={question.text}
            />

            <div className="vote-wordcloud-hint">
              <span>Keep it short and meaningful.</span>
              <span>{String(answer ?? '').length}/80</span>
            </div>
          </div>
        )}

        {/* Survey: Rating */}
        {questionType === 'rating' &&
          renderRatingInput(
            answer ?? 0,
            (value) =>
              updateSurveyAnswer(question.id, value),
            submitting,
            question.text,
          )}

        {/* Survey: Short Text */}
        {questionType === 'short_text' && (
          <div className="vote-wordcloud-field">
            <textarea
              className="vote-wordcloud-input"
              value={answer ?? ''}
              onChange={(event) =>
                updateSurveyAnswer(
                  question.id,
                  event.target.value.slice(0, 250),
                )
              }
              placeholder="Type your answer..."
              maxLength={250}
              rows={2}
              disabled={submitting}
              aria-label={question.text}
            />

            <div className="vote-wordcloud-hint">
              <span>Maximum 250 characters.</span>
              <span>{String(answer ?? '').length}/250</span>
            </div>
          </div>
        )}
      </section>
    )
  }

  // Loading
  if (loading) {
    return (
      <div className="vote-loading">
        Loading poll...
      </div>
    )
  }

  // Poll not found
  if (!poll) {
    return (
      <div className="vote-page">
        <div className="vote-message-card">
          <div className="vote-message-icon">
            <Icon name="alert" size={30} />
          </div>

          <h2>Poll unavailable</h2>

          <p>
            {error || 'We could not find this poll.'}
          </p>

          <a href="/">Go to LivePulse</a>
        </div>
      </div>
    )
  }

  const allQuestionAnswersSelected =
    activityQuestions.length > 0 &&
    activityQuestions.every(
      (question) =>
        (questionAnswers[question.id] || []).length > 0,
    )

  return (
    <div className="vote-page">

      {/* Header */}
      <header className="vote-topbar">
        <a className="vote-brand" href="/">
          <Logo size={30} />
          <span>LivePulse</span>
        </a>

        <span className="vote-topbar-label">
          {activityName.toUpperCase()}
        </span>
      </header>

      <main className="vote-main">
        <div className="vote-card">

          {/* Activity header */}
          <div className="vote-card-header">
            <span className="vote-live-label">
              <span />
              {`LIVE ${activityName.toUpperCase()}`}
            </span>

            <span className="vote-type-label">
              {activityName}
            </span>
          </div>

          {poll.image && (
            <img
              className="vote-poll-image"
              src={poll.image}
              alt="Poll"
            />
          )}

          <h1>{poll.title}</h1>

          {poll.description && (
            <p className="vote-description">
              {poll.description}
            </p>
          )}

          {/* Successful submission */}
          {submitted ? (
            <div className="vote-success">

              {isQuiz ? (
                <>
                  <div
                    className="vote-success-icon"
                    style={
                      quizResult?.isCorrect
                        ? {}
                        : {
                            background: 'rgba(248, 113, 113, 0.14)',
                            color: '#fca5a5',
                            boxShadow:
                              '0 0 0 10px rgba(248, 113, 113, 0.07)',
                          }
                    }
                  >
                    <Icon
                      name={
                        quizResult?.isCorrect
                          ? 'check'
                          : 'alert'
                      }
                      size={34}
                      strokeWidth={2.4}
                    />
                  </div>

                  <h2>
                    {quizResult?.isCorrect
                      ? 'Perfect score!'
                      : 'Quiz submitted!'}
                  </h2>

                  <p>
                    {quizResult?.isCorrect
                      ? 'Amazing! You answered every question correctly.'
                      : 'Your answers have been recorded. Keep practising!'}
                  </p>

                  <span>
                    Your score: {quizResult?.score ?? 0} point
                    {(quizResult?.score ?? 0) === 1 ? '' : 's'}
                  </span>
                </>
              ) : (
                <>
                  <div className="vote-success-icon">
                    <Icon
                      name="check"
                      size={34}
                      strokeWidth={2.4}
                    />
                  </div>

                  <h2>
                    {isWordCloud
                      ? 'Your word is in!'
                      : isSurvey
                        ? 'Survey submitted!'
                        : 'Thank you for participating!'}
                  </h2>

                  <p>
                    {isWordCloud
                      ? 'Your response has been added to the word cloud.'
                      : isSurvey
                        ? 'Your survey answers have been recorded successfully.'
                        : 'Your response has been recorded successfully.'}
                  </p>

                  <span>
                    Your voice makes a difference.
                  </span>
                </>
              )}
            </div>
          ) : pollUnavailable ? (

            // Closed activity
            <div className="vote-closed">
              <h2>This activity is closed</h2>
              <p>
                Submissions are no longer available for this activity.
              </p>
            </div>

          ) : (

            // Response form
            <form onSubmit={handleSubmit}>

              <div className="vote-instructions">
                <div>
                  <h2>
                    {isQuiz
                      ? 'Answer the questions'
                      : isMultipleChoice
                        ? 'Choose your answers'
                        : isWordCloud
                          ? 'Share your word'
                          : isSurvey
                            ? 'Your survey responses'
                            : isRating
                              ? 'Rate your experience'
                              : isRanking
                                ? 'Rank the options'
                                : isTextActivity
                                  ? 'Share your response'
                                  : 'Your response'}
                  </h2>

                  <p>
                    {isQuiz
                      ? 'Choose one answer for each question.'
                      : isMultipleChoice
                        ? allowMultiple
                          ? 'Select all options that apply for each question.'
                          : 'Choose one option for each question.'
                        : isWordCloud
                          ? 'Enter one word or a short phrase that comes to mind.'
                          : isSurvey
                            ? 'Answer the questions below and submit your survey.'
                            : isRating
                              ? 'Choose a score from 1 to 5 stars.'
                              : isRanking
                                ? 'Arrange the options from your most preferred to least preferred.'
                                : isTextActivity
                                  ? 'Write your response below.'
                                  : 'Choose one option to continue.'}
                  </p>
                </div>

                <span>
                  {activityName.toUpperCase()}
                </span>
              </div>

              {/* MULTIPLE CHOICE AND QUIZ */}
              {isQuestionBased ? (
                <div className="vote-survey-questions">
                  {activityQuestions.map(renderActivityQuestion)}
                </div>
              )

              /* SURVEY */
              : isSurvey ? (
                <div className="vote-survey-questions">
                  {(poll.questions || []).map(
                    renderSurveyQuestion,
                  )}
                </div>
              )

              /* WORD CLOUD, OPEN TEXT, Q&A, IDEAS */
              : isWordCloud || isTextActivity ? (
                <div className="vote-wordcloud-field">
                  <textarea
                    className="vote-wordcloud-input"
                    value={responseText}
                    onChange={(event) => {
                      const maxLength = isWordCloud ? 80 : 5000

                      setResponseText(
                        event.target.value.slice(0, maxLength),
                      )

                      setError('')
                    }}
                    placeholder={
                      isWordCloud
                        ? 'Type your word or phrase here...'
                        : pollType === 'q_and_a'
                          ? 'Type your question here...'
                          : pollType === 'ideas'
                            ? 'Share your idea here...'
                            : 'Type your response here...'
                    }
                    maxLength={isWordCloud ? 80 : 5000}
                    rows={4}
                    disabled={submitting}
                    aria-label="Your response"
                  />

                  <div className="vote-wordcloud-hint">
                    <span>
                      {isWordCloud
                        ? 'Keep it short and meaningful.'
                        : 'Your response matters.'}
                    </span>

                    <span>
                      {responseText.length}/{isWordCloud ? 80 : 5000}
                    </span>
                  </div>
                </div>
              )

              /* RATING */
              : isRating ? (
                renderRatingInput(
                  rating,
                  setRating,
                  submitting,
                )
              )

              /* RANKING */
              : isRanking ? (
                <div className="vote-options vote-ranking-options">
                  {ranking.map((optionId, index) => {
                    const option = (poll.options || []).find(
                      (item) => item.id === optionId,
                    )

                    if (!option) return null

                    return (
                      <div
                        className="vote-option vote-ranking-option"
                        key={optionId}
                      >
                        <span className="vote-option-number">
                          {String(index + 1).padStart(2, '0')}
                        </span>

                        <span className="vote-option-text">
                          {option.text}
                        </span>

                        <span className="vote-ranking-actions">
                          <button
                            type="button"
                            onClick={() =>
                              moveRankingItem(index, -1)
                            }
                            disabled={
                              submitting || index === 0
                            }
                            aria-label={`Move ${option.text} up`}
                          >
                            <Icon
                              name="chevron-up"
                              size={17}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              moveRankingItem(index, 1)
                            }
                            disabled={
                              submitting ||
                              index === ranking.length - 1
                            }
                            aria-label={`Move ${option.text} down`}
                          >
                            <Icon
                              name="chevron-down"
                              size={17}
                            />
                          </button>
                        </span>
                      </div>
                    )
                  })}
                </div>
              )

              : null}

              {/* Error message */}
              {error && (
                <div className="vote-error" role="alert">
                  {error}
                </div>
              )}

              {/* Submit */}
              <button
                className="vote-submit-button"
                type="submit"
                disabled={
                  submitting ||
                  (
                    isQuestionBased
                      ? !allQuestionAnswersSelected
                      : isSurvey
                        ? false
                        : isWordCloud || isTextActivity
                          ? !responseText.trim()
                          : isRating
                            ? rating < 1
                            : isRanking
                              ? ranking.length === 0
                              : false
                  )
                }
              >
                {submitting
                  ? 'Submitting your response...'
                  : isQuiz
                    ? 'Submit quiz'
                    : isMultipleChoice
                      ? 'Submit answers'
                      : isWordCloud
                        ? 'Submit word'
                        : isSurvey
                          ? 'Submit survey'
                          : isRating
                            ? 'Submit rating'
                            : isRanking
                              ? 'Submit ranking'
                              : 'Submit response'}

                {!submitting && (
                  <Icon name="arrow" size={18} />
                )}
              </button>

              <p className="vote-privacy-note">
                Your response is securely recorded by LivePulse.
              </p>
            </form>
          )}

          {!submitted && (
            <div className="vote-card-footer">
              <span>Powered by LivePulse</span>
              <span>Real-time audience engagement</span>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

export default VotePage
