import { useState } from 'react'
import AppLayout from './Layout'
import { Icon } from './Icons'
import './CreatePoll.css'

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || ''
).replace(/\/$/, '')

const getAuthToken = () => localStorage.getItem('livepulse-host-token')

const getHost = () => {
  try {
    return JSON.parse(localStorage.getItem('livepulse-host') || 'null')
  } catch {
    return null
  }
}

const INITIAL_OPTIONS = ['', '']

const createQuestion = (index = 0) => ({
  id: `question-${Date.now()}-${index}`,
  text: '',
  options: ['', ''],
  correctOption: null,
})

function CreatePoll() {
  const pollType =
    new URLSearchParams(window.location.search).get('type') ||
    'multiple_choice'

  const activityTypes = {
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

  const activityName = activityTypes[pollType] || 'Multiple Choice'

  const quizMode = pollType === 'quiz'
  const wordCloudMode = pollType === 'word_cloud'
  const surveyMode = pollType === 'survey'
  const questionBasedMode = ['multiple_choice', 'quiz'].includes(pollType)

  const optionBasedMode = [
    'ranking',
  ].includes(pollType)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [options, setOptions] = useState(INITIAL_OPTIONS)

  const [activityQuestions, setActivityQuestions] = useState([
    createQuestion(0),
  ])

  const [surveyQuestions, setSurveyQuestions] = useState([
    {
      id: 'question-1',
      text: '',
      type: 'multiple_choice',
      options: ['', ''],
      required: true,
    },
  ])

  const [allowMultiple, setAllowMultiple] = useState(false)
  const [showResults, setShowResults] = useState(true)
  const [anonymous, setAnonymous] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [createdPoll, setCreatedPoll] = useState(null)

  // --------------------------------------------------
  // Single-option activity helpers (Ranking)
  // --------------------------------------------------

  const updateOption = (index, value) => {
    setOptions((current) =>
      current.map((option, i) => (i === index ? value : option)),
    )
  }

  const addOption = () => {
    setOptions((current) => [...current, ''])
  }

  const removeOption = (index) => {
    if (options.length <= 2) return

    setOptions((current) => current.filter((_, i) => i !== index))
  }

  // --------------------------------------------------
  // Multiple Choice and Quiz question helpers
  // --------------------------------------------------

  const addActivityQuestion = () => {
    setActivityQuestions((current) => [
      ...current,
      createQuestion(current.length),
    ])
  }

  const removeActivityQuestion = (questionId) => {
    setActivityQuestions((current) =>
      current.filter((question) => question.id !== questionId),
    )
  }

  const updateActivityQuestion = (questionId, field, value) => {
    setActivityQuestions((current) =>
      current.map((question) =>
        question.id === questionId
          ? { ...question, [field]: value }
          : question,
      ),
    )
  }

  const updateActivityOption = (questionId, optionIndex, value) => {
    setActivityQuestions((current) =>
      current.map((question) =>
        question.id === questionId
          ? {
              ...question,
              options: question.options.map((option, index) =>
                index === optionIndex ? value : option,
              ),
            }
          : question,
      ),
    )
  }

  const addActivityOption = (questionId) => {
    setActivityQuestions((current) =>
      current.map((question) =>
        question.id === questionId
          ? { ...question, options: [...question.options, ''] }
          : question,
      ),
    )
  }

  const removeActivityOption = (questionId, optionIndex) => {
    setActivityQuestions((current) =>
      current.map((question) => {
        if (
          question.id !== questionId ||
          question.options.length <= 2
        ) {
          return question
        }

        let nextCorrectOption = question.correctOption

        if (nextCorrectOption === optionIndex) {
          nextCorrectOption = null
        } else if (
          nextCorrectOption !== null &&
          nextCorrectOption > optionIndex
        ) {
          nextCorrectOption -= 1
        }

        return {
          ...question,
          options: question.options.filter(
            (_, index) => index !== optionIndex,
          ),
          correctOption: nextCorrectOption,
        }
      }),
    )
  }

  // --------------------------------------------------
  // Survey helpers
  // --------------------------------------------------

  const addSurveyQuestion = () => {
    setSurveyQuestions((current) => [
      ...current,
      {
        id: `question-${Date.now()}-${current.length}`,
        text: '',
        type: 'multiple_choice',
        options: ['', ''],
        required: true,
      },
    ])
  }

  const removeSurveyQuestion = (questionId) => {
    setSurveyQuestions((current) =>
      current.filter((question) => question.id !== questionId),
    )
  }

  const updateSurveyQuestion = (questionId, field, value) => {
    setSurveyQuestions((current) =>
      current.map((question) =>
        question.id === questionId
          ? {
              ...question,
              [field]: value,
              ...(field === 'type' &&
              !['multiple_choice', 'checkboxes'].includes(value)
                ? { options: [] }
                : {}),
              ...(field === 'type' &&
              ['multiple_choice', 'checkboxes'].includes(value)
                ? { options: ['', ''] }
                : {}),
            }
          : question,
      ),
    )
  }

  const updateSurveyOption = (questionId, optionIndex, value) => {
    setSurveyQuestions((current) =>
      current.map((question) =>
        question.id === questionId
          ? {
              ...question,
              options: question.options.map((option, index) =>
                index === optionIndex ? value : option,
              ),
            }
          : question,
      ),
    )
  }

  const addSurveyOption = (questionId) => {
    setSurveyQuestions((current) =>
      current.map((question) =>
        question.id === questionId
          ? { ...question, options: [...question.options, ''] }
          : question,
      ),
    )
  }

  const removeSurveyOption = (questionId, optionIndex) => {
    setSurveyQuestions((current) =>
      current.map((question) =>
        question.id === questionId && question.options.length > 2
          ? {
              ...question,
              options: question.options.filter(
                (_, index) => index !== optionIndex,
              ),
            }
          : question,
      ),
    )
  }

  // --------------------------------------------------
  // Validation
  // --------------------------------------------------

  const createPoll = async (event) => {
    event.preventDefault()
    setError('')

    const cleanedTitle = title.trim()
    const cleanedOptions = options.map((option) => option.trim())

    if (!cleanedTitle) {
      setError('Please enter a title or question.')
      return
    }

    // Validate Multiple Choice and Quiz questions.
    if (questionBasedMode) {
      if (activityQuestions.length === 0) {
        setError('Please add at least one question.')
        return
      }

      for (let index = 0; index < activityQuestions.length; index++) {
        const question = activityQuestions[index]
        const questionNumber = index + 1

        if (!question.text.trim()) {
          setError(`Please enter the text for Question ${questionNumber}.`)
          return
        }

        if (question.options.length < 2) {
          setError(`Question ${questionNumber} needs at least two options.`)
          return
        }

        const cleanedQuestionOptions = question.options.map((option) =>
          option.trim(),
        )

        if (cleanedQuestionOptions.some((option) => !option)) {
          setError(`Please fill in every option for Question ${questionNumber}.`)
          return
        }

        if (
          new Set(cleanedQuestionOptions).size !==
          cleanedQuestionOptions.length
        ) {
          setError(`Please remove duplicate options in Question ${questionNumber}.`)
          return
        }

        if (
          quizMode &&
          (
            question.correctOption === null ||
            question.correctOption < 0 ||
            question.correctOption >= question.options.length
          )
        ) {
          setError(`Please select the correct answer for Question ${questionNumber}.`)
          return
        }
      }
    }

    // Validate Ranking options.
    if (optionBasedMode) {
      if (cleanedOptions.length < 2) {
        setError('Please add at least two options.')
        return
      }

      if (cleanedOptions.some((option) => !option)) {
        setError('Please fill in every answer option.')
        return
      }

      if (new Set(cleanedOptions).size !== cleanedOptions.length) {
        setError('Please remove duplicate answer options.')
        return
      }
    }

    // Validate Survey questions.
    if (surveyMode) {
      if (surveyQuestions.length === 0) {
        setError('Please add at least one Survey question.')
        return
      }

      for (const question of surveyQuestions) {
        if (!question.text.trim()) {
          setError('Please enter text for every Survey question.')
          return
        }

        if (
          ['multiple_choice', 'checkboxes'].includes(question.type)
        ) {
          if (question.options.length < 2) {
            setError(
              'Each Multiple Choice or Checkboxes question needs at least two options.',
            )
            return
          }

          const cleanedQuestionOptions = question.options.map((option) =>
            option.trim(),
          )

          if (cleanedQuestionOptions.some((option) => !option)) {
            setError('Please fill in every Survey answer option.')
            return
          }

          if (
            new Set(cleanedQuestionOptions).size !==
            cleanedQuestionOptions.length
          ) {
            setError('Please remove duplicate Survey answer options.')
            return
          }
        }
      }
    }

    setLoading(true)

    try {
      const response = await fetch(`${API_BASE_URL}/api/polls`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getAuthToken()}`,
        },

        body: JSON.stringify({
          title: cleanedTitle,
          description: description.trim(),
          type: pollType,
          creator_id: getHost()?.id,
          ...(questionBasedMode && {
            questions: activityQuestions.map((question) => ({
              id: question.id,
              text: question.text.trim(),
              type: pollType,
              required: true,
              options: question.options.map((option, index) => ({
                text: option.trim(),
                ...(quizMode
                  ? { is_correct: index === question.correctOption }
                  : {}),
              })),
            })),
          }),

          ...(optionBasedMode && {
            options: cleanedOptions.map((text) => ({
              text,
            })),
          }),

          ...(surveyMode && {
            questions: surveyQuestions.map((question) => ({
              id: question.id,
              text: question.text.trim(),
              type: question.type,
              required: question.required,
              ...(
                ['multiple_choice', 'checkboxes'].includes(question.type) && {
                  options: question.options.map((option) => ({
                    text: option.trim(),
                  })),
                }
              ),
            })),
          }),

          settings: {
            allow_multiple_answers:
              pollType === 'multiple_choice' ? allowMultiple : false,
            show_results: showResults,
            anonymous,
          },
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Unable to create poll.')
      }

      if (!data.poll?.id) {
        throw new Error('Poll was created, but its ID was not returned.')
      }

      localStorage.setItem('livepulse-current-poll', data.poll.id)
      setCreatedPoll(data.poll)
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const participantLink = createdPoll
    ? `${window.location.origin}/poll/${createdPoll.id}`
    : ''

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(participantLink)
      alert('Participant link copied!')
    } catch {
      setError('Unable to copy automatically. Please copy the link manually.')
    }
  }

  // --------------------------------------------------
  // Success screen
  // --------------------------------------------------

  if (createdPoll) {
    return (
      <AppLayout active="create">
        <div className="create-main">
          <section className="create-card success-card">
            <div className="success-icon">
              <Icon name="check" size={34} strokeWidth={2.4} />
            </div>

            <span className="create-eyebrow">
              {activityName.toUpperCase()} CREATED
            </span>

            <h1>Your {activityName.toLowerCase()} is ready!</h1>

            <p className="create-subtitle">
              Share this link with your audience so they can participate.
            </p>

            <div className="share-link-box">
              <span>{participantLink}</span>
              <button type="button" onClick={copyLink}>
                <Icon name="copy" size={16} />
                Copy link
              </button>
            </div>

            <div className="success-actions">
              <a
                className="primary-action"
                href={`/poll/${createdPoll.id}`}
              >
                <Icon name="external" size={17} />
                Open participant page
              </a>

              <a className="secondary-action" href="/">
                View results dashboard
              </a>
            </div>
          </section>
        </div>
      </AppLayout>
    )
  }

  // --------------------------------------------------
  // Main creator page
  // --------------------------------------------------

  return (
    <AppLayout
      active="create"
      topbarRight={
        <a className="ghost-button" href="/">
          <Icon name="back" size={16} />
          Back to dashboard
        </a>
      }
    >
      <div className="create-main">
        <div className="create-heading">
          <span className="create-eyebrow">
            {wordCloudMode
              ? 'CREATE A LIVE WORD CLOUD'
              : quizMode
                ? 'CREATE A LIVE QUIZ'
                : `CREATE A LIVE ${activityName.toUpperCase()}`}
          </span>

          <h1>Create a new {activityName}</h1>

          <p className="create-subtitle">
            {wordCloudMode
              ? 'Collect words and short phrases from your audience and watch them form a live word cloud.'
              : quizMode
                ? 'Challenge your audience with multiple questions and find out who gets them right.'
                : questionBasedMode
                  ? 'Create one or more questions for your audience to answer.'
                  : 'Ask your audience a question and collect responses instantly.'}
          </p>
        </div>

        <form className="create-card" onSubmit={createPoll}>
          {/* Activity title and description */}
          <div className="form-section">
            <div className="section-heading">
              <span className="section-number">01</span>
              <div>
                <h2>{questionBasedMode ? 'Activity details' : 'Your question'}</h2>
                <p>
                  {questionBasedMode
                    ? 'Give your activity a title and optional description.'
                    : 'What would you like to ask your audience?'}
                </p>
              </div>
            </div>

            <label className="field-label" htmlFor="poll-title">
              {surveyMode
                ? 'Survey title'
                : questionBasedMode
                  ? `${activityName} title`
                  : wordCloudMode
                    ? 'Word Cloud prompt'
                    : 'Poll question'}
              <span>*</span>
            </label>

            <input
              id="poll-title"
              className="create-input"
              type="text"
              placeholder={
                questionBasedMode
                  ? `e.g. ${quizMode ? 'JavaScript Knowledge Quiz' : 'Programming Preferences'}`
                  : wordCloudMode
                    ? 'e.g. Describe our team in one word'
                    : 'e.g. Which programming language do you prefer?'
              }
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={200}
              required
            />

            <label className="field-label" htmlFor="poll-description">
              Description <span className="optional-label">Optional</span>
            </label>

            <textarea
              id="poll-description"
              className="create-textarea"
              placeholder="Add some context to your activity..."
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              maxLength={1000}
            />
          </div>

          {/* Multiple Choice and Quiz question editor */}
          {questionBasedMode && (
            <>
              <div className="form-divider" />

              <div className="form-section">
                <div className="section-heading">
                  <span className="section-number">02</span>
                  <div>
                    <h2>{quizMode ? 'Quiz questions' : 'Poll questions'}</h2>
                    <p>
                      {quizMode
                        ? 'Add questions, answer choices and select the correct answer for each one.'
                        : 'Add questions and the choices your audience can vote for.'}
                    </p>
                  </div>
                </div>

                {quizMode && (
                  <p
                    style={{
                      marginBottom: 18,
                      padding: '12px 15px',
                      borderRadius: 12,
                      background: 'rgba(139, 107, 255, 0.10)',
                      color: '#c9bdff',
                      fontSize: 13.5,
                      lineHeight: 1.6,
                    }}
                  >
                    Select the radio button beside the correct answer in
                    every question. Participants will not see your answers.
                  </p>
                )}

                {activityQuestions.map((question, index) => (
                  <div
                    key={question.id}
                    style={{
                      padding: 20,
                      marginBottom: 18,
                      border: '1px solid var(--border-color)',
                      borderRadius: 14,
                      background: 'rgba(139, 107, 255, 0.04)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 16,
                      }}
                    >
                      <strong>Question {index + 1}</strong>

                      {activityQuestions.length > 1 && (
                        <button
                          type="button"
                          className="remove-option"
                          onClick={() => removeActivityQuestion(question.id)}
                          aria-label={`Remove question ${index + 1}`}
                          title="Remove question"
                        >
                          <Icon
                            name="plus"
                            size={18}
                            className="rotate-45"
                          />
                        </button>
                      )}
                    </div>

                    <label className="field-label">
                      Question text <span>*</span>
                    </label>

                    <input
                      className="create-input"
                      type="text"
                      placeholder={`Enter Question ${index + 1}...`}
                      value={question.text}
                      onChange={(event) =>
                        updateActivityQuestion(
                          question.id,
                          'text',
                          event.target.value,
                        )
                      }
                      maxLength={250}
                      required
                    />

                    <label className="field-label">
                      Answer options <span>*</span>
                    </label>

                    <div className="options-editor">
                      {question.options.map((option, optionIndex) => (
                        <div
                          className="create-option-row"
                          key={optionIndex}
                        >
                          <span className="create-option-number">
                            {String(optionIndex + 1).padStart(2, '0')}
                          </span>

                          <input
                            className="create-input option-input"
                            type="text"
                            placeholder={`Option ${optionIndex + 1}`}
                            value={option}
                            onChange={(event) =>
                              updateActivityOption(
                                question.id,
                                optionIndex,
                                event.target.value,
                              )
                            }
                            maxLength={150}
                            required
                          />

                          {quizMode && (
                            <label
                              title="Mark as correct answer"
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: 4,
                                flex: 'none',
                                color:
                                  question.correctOption === optionIndex
                                    ? '#b9a6ff'
                                    : 'var(--text-muted)',
                                fontSize: 10,
                                fontWeight: 650,
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                type="radio"
                                name={`correct-answer-${question.id}`}
                                checked={
                                  question.correctOption === optionIndex
                                }
                                onChange={() =>
                                  updateActivityQuestion(
                                    question.id,
                                    'correctOption',
                                    optionIndex,
                                  )
                                }
                                aria-label={`Mark option ${optionIndex + 1} as correct`}
                                style={{
                                  width: 18,
                                  height: 18,
                                  accentColor: '#8b6bff',
                                  cursor: 'pointer',
                                }}
                              />
                              Correct
                            </label>
                          )}

                          <button
                            className="remove-option"
                            type="button"
                            onClick={() =>
                              removeActivityOption(question.id, optionIndex)
                            }
                            disabled={question.options.length <= 2}
                            aria-label={`Remove option ${optionIndex + 1}`}
                            title="Remove option"
                          >
                            <Icon
                              name="plus"
                              size={18}
                              className="rotate-45"
                            />
                          </button>
                        </div>
                      ))}
                    </div>

                    <button
                      className="add-option-button"
                      type="button"
                      onClick={() => addActivityOption(question.id)}
                    >
                      <Icon name="plus" size={17} />
                      Add another option
                    </button>
                  </div>
                ))}

                <button
                  className="add-option-button"
                  type="button"
                  onClick={addActivityQuestion}
                >
                  <Icon name="plus" size={17} />
                  Add another question
                </button>
              </div>
            </>
          )}

          {/* Ranking options */}
          {optionBasedMode && (
            <>
              <div className="form-divider" />

              <div className="form-section">
                <div className="section-heading">
                  <span className="section-number">02</span>
                  <div>
                    <h2>Answer options</h2>
                    <p>Add the choices your audience can rank.</p>
                  </div>
                </div>

                <div className="options-editor">
                  {options.map((option, index) => (
                    <div className="create-option-row" key={index}>
                      <span className="create-option-number">
                        {String(index + 1).padStart(2, '0')}
                      </span>

                      <input
                        className="create-input option-input"
                        type="text"
                        placeholder={`Option ${index + 1}`}
                        value={option}
                        onChange={(event) =>
                          updateOption(index, event.target.value)
                        }
                        maxLength={150}
                        required
                      />

                      <button
                        className="remove-option"
                        type="button"
                        onClick={() => removeOption(index)}
                        disabled={options.length <= 2}
                        aria-label={`Remove option ${index + 1}`}
                        title="Remove option"
                      >
                        <Icon
                          name="plus"
                          size={18}
                          className="rotate-45"
                        />
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  className="add-option-button"
                  type="button"
                  onClick={addOption}
                >
                  <Icon name="plus" size={17} />
                  Add another option
                </button>
              </div>
            </>
          )}

          {/* Word Cloud information */}
          {wordCloudMode && (
            <>
              <div className="form-divider" />

              <div className="form-section">
                <div className="section-heading">
                  <span className="section-number">02</span>
                  <div>
                    <h2>How it works</h2>
                    <p>
                      Your audience contributes words instead of selecting
                      options.
                    </p>
                  </div>
                </div>

                <div
                  style={{
                    padding: '16px 18px',
                    borderRadius: 14,
                    background: 'rgba(139, 107, 255, 0.10)',
                    color: 'var(--text-muted)',
                    fontSize: 13.5,
                    lineHeight: 1.7,
                  }}
                >
                  Participants can submit one word or a short phrase, up to
                  80 characters. Repeated words will appear more prominently
                  in your results.
                </div>
              </div>
            </>
          )}

          {/* Survey editor - existing functionality */}
          {surveyMode && (
            <>
              <div className="form-divider" />

              <div className="form-section">
                <div className="section-heading">
                  <span className="section-number">02</span>
                  <div>
                    <h2>Survey questions</h2>
                    <p>
                      Add questions and choose how your audience should
                      respond.
                    </p>
                  </div>
                </div>

                {surveyQuestions.map((question, index) => (
                  <div
                    key={question.id}
                    style={{
                      padding: 20,
                      marginBottom: 18,
                      border: '1px solid var(--border-color)',
                      borderRadius: 14,
                      background: 'rgba(139, 107, 255, 0.04)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 16,
                      }}
                    >
                      <strong>Question {index + 1}</strong>

                      {surveyQuestions.length > 1 && (
                        <button
                          type="button"
                          className="remove-option"
                          onClick={() => removeSurveyQuestion(question.id)}
                          aria-label={`Remove question ${index + 1}`}
                        >
                          <Icon
                            name="plus"
                            size={18}
                            className="rotate-45"
                          />
                        </button>
                      )}
                    </div>

                    <label className="field-label">
                      Question text <span>*</span>
                    </label>

                    <input
                      className="create-input"
                      type="text"
                      placeholder="Enter your Survey question..."
                      value={question.text}
                      onChange={(event) =>
                        updateSurveyQuestion(
                          question.id,
                          'text',
                          event.target.value,
                        )
                      }
                      maxLength={250}
                      required
                    />

                    <label className="field-label">
                      Response type
                    </label>

                    <select
                      className="create-input"
                      value={question.type}
                      onChange={(event) =>
                        updateSurveyQuestion(
                          question.id,
                          'type',
                          event.target.value,
                        )
                      }
                      style={{ cursor: 'pointer', marginBottom: 16 }}
                    >
                      <option value="multiple_choice">Multiple Choice</option>
                      <option value="word_cloud">Word Cloud</option>
                      <option value="checkboxes">Checkboxes</option>
                      <option value="rating">Rating (1–5)</option>
                      <option value="short_text">Short Text</option>
                    </select>

                    {['multiple_choice', 'checkboxes'].includes(question.type) && (
                      <div>
                        <label className="field-label">
                          Answer options
                        </label>

                        {question.options.map((option, optionIndex) => (
                          <div
                            className="create-option-row"
                            key={optionIndex}
                            style={{ marginBottom: 10 }}
                          >
                            <span className="create-option-number">
                              {String(optionIndex + 1).padStart(2, '0')}
                            </span>

                            <input
                              className="create-input option-input"
                              type="text"
                              placeholder={`Option ${optionIndex + 1}`}
                              value={option}
                              onChange={(event) =>
                                updateSurveyOption(
                                  question.id,
                                  optionIndex,
                                  event.target.value,
                                )
                              }
                              maxLength={150}
                              required
                            />

                            <button
                              type="button"
                              className="remove-option"
                              disabled={question.options.length <= 2}
                              onClick={() =>
                                removeSurveyOption(question.id, optionIndex)
                              }
                              aria-label={`Remove option ${optionIndex + 1}`}
                            >
                              <Icon
                                name="plus"
                                size={18}
                                className="rotate-45"
                              />
                            </button>
                          </div>
                        ))}

                        <button
                          type="button"
                          className="add-option-button"
                          onClick={() => addSurveyOption(question.id)}
                        >
                          <Icon name="plus" size={17} />
                          Add option
                        </button>
                      </div>
                    )}

                    {question.type === 'word_cloud' && (
                      <p className="create-subtitle">
                        Participants can submit a word or short phrase.
                      </p>
                    )}

                    {question.type === 'rating' && (
                      <p className="create-subtitle">
                        Participants will rate their response on a scale of
                        1 to 5.
                      </p>
                    )}

                    {question.type === 'short_text' && (
                      <p className="create-subtitle">
                        Participants can enter a short response of up to
                        250 characters.
                      </p>
                    )}

                    <label
                      className="setting-row"
                      style={{ marginTop: 16 }}
                    >
                      <span>
                        <strong>Required question</strong>
                        <small>
                          Participants must answer this question.
                        </small>
                      </span>

                      <input
                        type="checkbox"
                        checked={question.required}
                        onChange={(event) =>
                          updateSurveyQuestion(
                            question.id,
                            'required',
                            event.target.checked,
                          )
                        }
                      />
                    </label>
                  </div>
                ))}

                <button
                  className="add-option-button"
                  type="button"
                  onClick={addSurveyQuestion}
                >
                  <Icon name="plus" size={17} />
                  Add another question
                </button>
              </div>
            </>
          )}

          {/* Settings */}
          <div className="form-divider" />

          <div className="form-section">
            <div className="section-heading">
              <span className="section-number">03</span>
              <div>
                <h2>
                  {surveyMode
                    ? 'Survey settings'
                    : quizMode
                      ? 'Quiz settings'
                      : wordCloudMode
                        ? 'Word Cloud settings'
                        : 'Poll settings'}
                </h2>
                <p>Choose how your audience can participate.</p>
              </div>
            </div>

            {pollType === 'multiple_choice' && (
              <label className="setting-row">
                <span>
                  <strong>Allow multiple answers</strong>
                  <small>
                    Participants can select more than one option per
                    question.
                  </small>
                </span>

                <input
                  type="checkbox"
                  checked={allowMultiple}
                  onChange={(event) =>
                    setAllowMultiple(event.target.checked)
                  }
                />
              </label>
            )}

            {(quizMode || wordCloudMode) && (
              <div className="setting-row">
                <span>
                  <strong>
                    {quizMode
                      ? 'One correct answer per question'
                      : 'One submission per participant'}
                  </strong>

                  <small>
                    {quizMode
                      ? 'Each quiz question has one correct answer. Scores are calculated automatically.'
                      : 'Each participant can contribute one word or phrase.'}
                  </small>
                </span>

                <Icon name="check" size={21} />
              </div>
            )}

            <label className="setting-row">
              <span>
                <strong>Show results to participants</strong>
                <small>
                  Allow participants to see the poll results.
                </small>
              </span>

              <input
                type="checkbox"
                checked={showResults}
                onChange={(event) => setShowResults(event.target.checked)}
              />
            </label>

            <label className="setting-row">
              <span>
                <strong>Anonymous poll</strong>
                <small>Mark this poll as anonymous.</small>
              </span>

              <input
                type="checkbox"
                checked={anonymous}
                onChange={(event) => setAnonymous(event.target.checked)}
              />
            </label>
          </div>

          {error && (
            <div className="create-error" role="alert">
              {error}
            </div>
          )}

          <div className="create-submit-area">
            <p>All fields marked * are required.</p>

            <button
              className="create-submit-button"
              type="submit"
              disabled={loading}
            >
              {loading
                ? 'Creating...'
                : `Create ${activityName.toLowerCase()}`}

              {!loading && <Icon name="arrow" size={18} />}
            </button>
          </div>
        </form>
      </div>
    </AppLayout>
  )
}

export default CreatePoll
