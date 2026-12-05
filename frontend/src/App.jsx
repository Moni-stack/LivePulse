import { useCallback, useEffect, useRef, useState } from 'react'
import VotePage from './VotePage'
import CreatePoll from './CreatePoll'
import AppLayout from './Layout'
import { Icon } from './Icons'
import { Donut, HeroArt } from './Visuals'
import { OPTION_COLORS, POLL_TYPES, timeAgo } from './visualData'
import './App.css'
import AuthPage from './AuthPage'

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

const getAuthHeaders = () => ({
  Authorization: `Bearer ${getAuthToken()}`,
})

const WS_BASE_URL = API_BASE_URL
  ? API_BASE_URL.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')
  : `${window.location.protocol}//${window.location.host}`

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

function App() {
  const [pathname, setPathname] = useState(window.location.pathname)
  const [token, setToken] = useState(getAuthToken())

  useEffect(() => {
    const handleNavigation = () => {
      setPathname(window.location.pathname)
      setToken(getAuthToken())
    }

    window.addEventListener('popstate', handleNavigation)

    return () => window.removeEventListener('popstate', handleNavigation)
  }, [])

  const pollRoute = pathname.match(/^\/poll\/([a-fA-F0-9]{24})\/?$/)
  const resultsRoute = pathname.match(/^\/results\/([a-fA-F0-9]{24})\/?$/)

  // Participants can access polls without logging in.
  if (pollRoute) return <VotePage pollId={pollRoute[1]} />

  // Host authentication pages.
  if (pathname === '/login' || pathname === '/signup') {
    return (
      <AuthPage
        mode={pathname === '/signup' ? 'signup' : 'login'}
        onAuthenticated={() => {
          setToken(getAuthToken())
          window.history.pushState({}, '', '/')
          setPathname('/')
        }}
      />
    )
  }

  // All remaining routes require host authentication.
  if (!token) {
    return <AuthPage mode="login" />
  }

  if (resultsRoute) {
    return <ResultsDashboard pollId={resultsRoute[1]} />
  }

  if (pathname === '/create') return <CreatePoll />

  return <MyPolls />
}

// --------------------------------------------------
// MAIN DASHBOARD
// --------------------------------------------------

function MyPolls() {
  const [polls, setPolls] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const host = getHost()
  const CREATOR_ID = host?.id

  const fetchPolls = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/polls/creator/${encodeURIComponent(CREATOR_ID)}`,
        { 
            headers: getAuthHeaders(),
        },
      )  

      if (!response.ok) {
        throw new Error('Unable to fetch your polls')
      }

      const data = await response.json()
      const creatorPolls = data.polls ?? []

      const pollsWithResults = await Promise.all(
        creatorPolls.map(async (poll) => {
          try {
            const resultResponse = await fetch(
              `${API_BASE_URL}/api/polls/${poll.id}/results`,
              {
                headers: getAuthHeaders(),
              },
            )

            if (!resultResponse.ok) {
              return { ...poll, totalVotes: 0 }
            }

            const resultData = await resultResponse.json()

            return {
              ...poll,
              totalVotes: resultData.results?.total_votes ?? 0,
            }
          } catch {
            return { ...poll, totalVotes: 0 }
          }
        }),
      )

      setPolls(pollsWithResults)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchPolls()
  }, [fetchPolls])

// Listen for live vote updates for every poll in My Polls.
const pollIds = polls
  .map((poll) => poll.id)
  .filter(Boolean)
  .join(',')

useEffect(() => {
  if (!pollIds) return

  let isActive = true
  const sockets = new Map()
  const reconnectTimers = new Map()
  const reconnectDelays = new Map()

  const updatePollVotes = async (pollId) => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/polls/${pollId}/results`,
        {
          headers: getAuthHeaders(),
        },
      )

      if (!response.ok) return

      const data = await response.json()
      const totalVotes = data.results?.total_votes ?? 0

      if (!isActive) return

      setPolls((currentPolls) =>
        currentPolls.map((poll) =>
          poll.id === pollId
            ? { ...poll, totalVotes }
            : poll,
        ),
      )
    } catch (err) {
      console.error('Failed to update poll vote count:', err)
    }
  }

  const connect = (pollId) => {
    if (!isActive) return

    const socket = new WebSocket(
      `${WS_BASE_URL}/api/polls/${pollId}/ws`,
    )

    sockets.set(pollId, socket)

    socket.onopen = () => {
      reconnectDelays.set(pollId, 2000)
    }

    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data)

        if (message.type === 'vote_submitted') {
          updatePollVotes(pollId)
        }
      } catch {
        console.error('Invalid WebSocket message received')
      }
    }

    socket.onclose = () => {
      if (!isActive) return

      const delay = reconnectDelays.get(pollId) || 2000

      const timer = setTimeout(() => {
        reconnectDelays.set(
          pollId,
          Math.min(delay * 2, 15000),
        )

        connect(pollId)
      }, delay)

      reconnectTimers.set(pollId, timer)
    }

    socket.onerror = () => {
      socket.close()
    }
  }

  pollIds.split(',').forEach((pollId) => {
    reconnectDelays.set(pollId, 2000)
    connect(pollId)
  })

  return () => {
    isActive = false

    reconnectTimers.forEach((timer) => clearTimeout(timer))

    sockets.forEach((socket) => socket.close())
  }
}, [pollIds])


  const formatDate = (date) => {
    if (!date) return 'Recently created'

    return new Date(date).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  }

  const totalVotesAll = polls.reduce(
    (total, poll) => total + (poll.totalVotes || 0),
    0,
  )

  const activePolls = polls.filter((poll) => poll.is_active).length
  const recentPolls = polls.slice(0, 4)
  const chartPolls = polls.slice(0, 8)
  const chartMax = Math.max(
    1,
    ...chartPolls.map((poll) => poll.totalVotes || 0),
  )

  return (
    <AppLayout
      active="home"
      topbarRight={
        <button className="ghost-button" onClick={fetchPolls}>
          <Icon name="refresh" size={16} />
          Refresh
        </button>
      }
    >
      <section className="hero">
        <div className="hero-copy">
          <h1>
            Create. Share. Get <span>Live Results.</span>
          </h1>
          <p>Run polls, gather opinions and see real-time insights.</p>

          <div className="hero-actions">
            <a className="primary-button" href="/create">
              <Icon name="plus" size={18} />
              Create a Poll
              <Icon name="arrow" size={18} />
            </a>

            <a className="text-link" href="#my-polls">
              <Icon name="grid" size={18} />
              View my polls
            </a>
          </div>
        </div>

        <HeroArt />
      </section>

      <section className="block">
        <div className="block-heading">
          <div>
            <h2>Choose a Poll Type</h2>
            <p>Pick the perfect format for your question</p>
          </div>
        </div>

        <div className="type-grid">
          {POLL_TYPES.map((type) => (
            <a
              className="type-card"
              href={type.href}
              key={type.key}
            >
              <span className={`type-icon tone-${type.tone}`}>
                <Icon name={type.icon} size={26} />
              </span>

              <span className="type-text">
                <strong>{type.title}</strong>
                <small>{type.text}</small>
              </span>

              <span className="type-go">
                <Icon name="arrow" size={17} />
              </span>
            </a>
          ))}
        </div>
      </section>

      {error && <div className="error-message">{error}</div>}

      <div className="home-split">
        <section className="panel">
          <div className="panel-heading">
            <h2>Your Recent Polls</h2>
          </div>

          {loading ? (
            <div className="panel-empty">Loading your polls...</div>
          ) : recentPolls.length === 0 ? (
            <div className="panel-empty">
              No polls yet. Create your first poll to get started.
            </div>
          ) : (
            <ul className="recent-list">
              {recentPolls.map((poll) => (
                <li key={poll.id}>
                  <a className="recent-row" href={`/results/${poll.id}`}>
                    <span className="recent-icon">
                      <Icon name="polls" size={22} />
                    </span>

                    <span className="recent-text">
                      <strong>{poll.title}</strong>
                      <small>
                        Created {timeAgo(poll.created_at)} &bull;{' '}
                        {poll.totalVotes} responses
                      </small>
                    </span>

                    <span
                      className={`status-chip ${
                        poll.is_active ? 'live' : 'ended'
                      }`}
                    >
                      {poll.is_active ? 'Live' : 'Ended'}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <h2>Platform Overview</h2>
          </div>

          <div className="overview">
            <div className="overview-stats">
              <div className="overview-stat">
                <span className="overview-icon">
                  <Icon name="votes" size={22} />
                </span>
                <div>
                  <strong>{totalVotesAll}</strong>
                  <span>Total Responses</span>
                </div>
              </div>

              <div className="overview-stat">
                <span className="overview-icon blue">
                  <Icon name="polls" size={22} />
                </span>
                <div>
                  <strong>{polls.length}</strong>
                  <span>Total Polls</span>
                </div>
              </div>

              <div className="overview-stat">
                <span className="overview-icon green">
                  <Icon name="check" size={22} />
                </span>
                <div>
                  <strong>{activePolls}</strong>
                  <span>Active Polls</span>
                </div>
              </div>
            </div>

            <div className="overview-chart" aria-label="Responses per poll">
              {chartPolls.length === 0 ? (
                <span className="chart-empty">
                  Responses per poll will appear here
                </span>
              ) : (
                chartPolls.map((poll) => (
                  <div
                    className="chart-col"
                    key={poll.id}
                    title={`${poll.title}: ${poll.totalVotes} responses`}
                  >
                    <span className="chart-value">{poll.totalVotes}</span>
                    <span
                      className="chart-bar"
                      style={{
                        height: `${Math.max(
                          ((poll.totalVotes || 0) / chartMax) * 100,
                          4,
                        )}%`,
                      }}
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      <section className="block" id="my-polls">
        <div className="block-heading">
          <div>
            <h2>My Polls</h2>
            <p>Manage your polls and see how your audience responds.</p>
          </div>

          <span className="count-pill">{polls.length} polls</span>
        </div>

        {loading ? (
          <div className="loading-screen">Loading your polls...</div>
        ) : polls.length === 0 ? (
          <section className="empty-polls">
            <div className="empty-polls-icon">
              <Icon name="polls" size={30} />
            </div>
            <h2>No polls yet</h2>
            <p>Create your first poll and share it with your audience.</p>
            <a className="primary-button" href="/create">
              <Icon name="plus" size={18} />
              Create your first poll
            </a>
          </section>
        ) : (
          <div className="polls-grid">
            {polls.map((poll) => {
              const isQuestionBased = [
                'multiple_choice',
                'quiz',
                'survey',
              ].includes(poll.type)

              const questionCount = poll.questions?.length ?? 0
              const optionCount = poll.options?.length ?? 0

              return (
                <article className="my-poll-card" key={poll.id}>
                  <div className="my-poll-card-top">
                    <span className="poll-type">
                      {ACTIVITY_NAMES[poll.type] || 'Poll'}
                    </span>

                    <span
                      className={`poll-status ${poll.is_active ? '' : 'closed'}`}
                    >
                      {poll.is_active ? 'Active' : 'Closed'}
                    </span>
                  </div>

                  <h3>{poll.title}</h3>

                  {poll.description && (
                    <p className="my-poll-description">
                      {poll.description}
                    </p>
                  )}

                  <div className="my-poll-meta">
                    <div>
                      <strong>{poll.totalVotes}</strong>
                      <span>Responses</span>
                    </div>

                    <div>
                      <strong>
                        {isQuestionBased
                          ? questionCount
                          : optionCount}
                      </strong>
                      <span>
                        {isQuestionBased ? 'Questions' : 'Options'}
                      </span>
                    </div>

                    <div>
                      <strong>{formatDate(poll.created_at)}</strong>
                      <span>Created</span>
                    </div>
                  </div>

                  <div className="my-poll-actions">
                    <a
                      className="primary-button small"
                      href={`/results/${poll.id}`}
                    >
                      View results
                    </a>

                    <a
                      className="secondary-button small"
                      href={`/poll/${poll.id}`}
                    >
                      Open poll
                    </a>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </AppLayout>
  )
}

// --------------------------------------------------
// RESULTS HELPERS
// --------------------------------------------------

function StatCard({ label, value, caption }) {
  return (
    <div className="stat-card">
      <span className="stat-label">{label}</span>
      <strong>{value}</strong>
      <span className="stat-caption">{caption}</span>
    </div>
  )
}

function EmptyResults({ title, message }) {
  return (
    <div className="empty-state">
      <h3>{title}</h3>
      <p>{message}</p>
    </div>
  )
}

function getPercentage(count, total) {
  if (!total) return 0
  return Math.round((count / total) * 100)
}

// Survey answers are JSON-encoded by the backend.
// This helper converts them into readable values.
function parseSurveyAnswer(answer) {
  try {
    return JSON.parse(answer)
  } catch {
    return answer
  }
}

function formatSurveyAnswer(answer, question) {
  const parsed = parseSurveyAnswer(answer)

  const optionList = question?.options ?? []

  const getOptionText = (value) => {
    const matchingOption = optionList.find(
      (option) => option.id === value || option.option_id === value,
    )

    return matchingOption?.text ?? value
  }

  if (Array.isArray(parsed)) {
    return parsed.map(getOptionText).join(', ')
  }

  if (typeof parsed === 'string') {
    return getOptionText(parsed)
  }

  return String(parsed)
}

// --------------------------------------------------
// RESULTS DASHBOARD
// --------------------------------------------------

function ResultsDashboard({ pollId }) {
  const [poll, setPoll] = useState(null)
  const [results, setResults] = useState(null)
  const [connectionStatus, setConnectionStatus] = useState('connecting')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const socketRef = useRef(null)
  const reconnectTimerRef = useRef(null)

  const fetchResults = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/polls/${pollId}/results`, {
        headers: getAuthHeaders(),
      })
      if (!response.ok) {
        throw new Error('Unable to fetch poll results')
      }

      const data = await response.json()
      setResults(data.results)
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [pollId])

  const fetchPoll = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/polls/${pollId}`)

      if (!response.ok) {
        throw new Error('Unable to fetch poll details')
      }

      const data = await response.json()
      setPoll(data.poll)
    } catch (err) {
      setError(err.message)
    }
  }, [pollId])

  useEffect(() => {
    setLoading(true)
    fetchPoll()
    fetchResults()
  }, [fetchPoll, fetchResults])

  // WebSocket connection for live result updates.
  useEffect(() => {
    let isActive = true
    let reconnectDelay = 2000

    const connectWebSocket = () => {
      if (!isActive) return

     const socket = new WebSocket(
      `${WS_BASE_URL}/api/polls/${pollId}/ws`,
    )

      socketRef.current = socket
      setConnectionStatus('connecting')

      socket.onopen = () => {
        reconnectDelay = 2000
        setConnectionStatus('connected')
      }

      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data)

          if (message.type === 'vote_submitted') {
            fetchResults()
          }
        } catch {
          console.error('Invalid WebSocket message received')
        }
      }

      socket.onerror = () => {
        setConnectionStatus('disconnected')
      }

      socket.onclose = () => {
        if (!isActive) return

        setConnectionStatus('disconnected')

        reconnectTimerRef.current = setTimeout(() => {
          reconnectDelay = Math.min(reconnectDelay * 2, 15000)
          connectWebSocket()
        }, reconnectDelay)
      }
    }

    connectWebSocket()

    return () => {
      isActive = false
      clearTimeout(reconnectTimerRef.current)
      socketRef.current?.close()
    }
  }, [pollId, fetchResults])

  const totalVotes = results?.total_votes ?? 0
  const pollType = poll?.type ?? results?.type

  const isMultipleChoice = pollType === 'multiple_choice'
  const isQuiz = pollType === 'quiz'
  const isQuestionBased = isMultipleChoice || isQuiz

  const isWordCloud = pollType === 'word_cloud'
  const isRating = pollType === 'rating'
  const isRanking = pollType === 'ranking'
  const isSurvey = pollType === 'survey'
  const isTextActivity = ['open_text', 'q_and_a', 'ideas'].includes(pollType)

  const wordCloud = results?.word_cloud ?? []
  const textResponses = results?.text_responses ?? []
  const rating = results?.rating
  const ranking = results?.ranking ?? []
  const surveyAnswers = results?.survey_answers ?? []

  const quiz = results?.quiz

  const correctAnswers = quiz?.correct_answers ?? 0
  const incorrectAnswers = quiz?.incorrect_answers ?? 0
  const accuracy = quiz?.accuracy ?? 0
  const totalScore = quiz?.total_score ?? 0

  const maxWordCount = Math.max(
    1,
    ...wordCloud.map((item) => item.count),
  )

  const optionSegments = (results?.options ?? []).map(
    (option, index) => ({
      key: option.option_id,
      value: option.vote_count,
      color: OPTION_COLORS[index % OPTION_COLORS.length],
    }),
  )

  const ratingDistribution = rating?.distribution ?? []
  const rankingResults = ranking
  const surveyQuestions = poll?.questions ?? []

  // New question-based Multiple Choice and Quiz results.
  const questionResults = results?.question_results ?? []

  const getQuestion = (questionId) =>
    surveyQuestions.find((question) => question.id === questionId)

  if (loading && !results) {
    return <div className="loading-screen">Loading LivePulse...</div>
  }

  return (
    <AppLayout
      active="polls"
      topbarRight={
        <>
          <span className={`connection-pill ${connectionStatus}`}>
            <span className={`connection-dot ${connectionStatus}`} />
            <span className="connection-label">
              {connectionStatus === 'connected'
                ? 'Live connection'
                : connectionStatus === 'connecting'
                  ? 'Connecting...'
                  : 'Reconnecting...'}
            </span>
          </span>

          <a className="ghost-button" href="/">
            <Icon name="back" size={16} />
            My polls
          </a>

          <button className="ghost-button" onClick={fetchResults}>
            <Icon name="refresh" size={16} />
            Refresh
          </button>
        </>
      }
    >
      {error && <div className="error-message">{error}</div>}

      <section className="poll-card">
        {/* Poll heading */}
        <div className="poll-card-header">
          <div className="poll-card-tags">
            <span className="live-badge">
              <span /> LIVE
            </span>

            <span className="poll-type">
              {ACTIVITY_NAMES[pollType] || 'Poll'}
            </span>
          </div>

          <span className={`poll-status ${poll?.is_active ? '' : 'closed'}`}>
            {poll?.is_active ? 'Active' : 'Closed'}
          </span>
        </div>

        <h1 className="results-title">
          {poll?.title ?? results?.title ?? 'Loading poll question...'}
        </h1>

        {poll?.description && (
          <p className="poll-description">{poll.description}</p>
        )}

        {/* Overview statistics */}
        <div className="stats-grid">
          <StatCard
            label="Total responses"
            value={totalVotes}
            caption="Participants who responded"
          />

          {isQuiz ? (
            <>
              <StatCard
                label="Correct answers"
                value={correctAnswers}
                caption="Correct question attempts"
              />

              <StatCard
                label="Incorrect answers"
                value={incorrectAnswers}
                caption="Incorrect question attempts"
              />

              <StatCard
                label="Accuracy"
                value={`${Number(accuracy).toFixed(1)}%`}
                caption="Correct question attempts"
              />

              <StatCard
                label="Total score"
                value={totalScore}
                caption="Points earned"
              />
            </>
          ) : isWordCloud ? (
            <StatCard
              label="Unique words"
              value={wordCloud.length}
              caption="Different words submitted"
            />
          ) : isRating ? (
            <>
              <StatCard
                label="Average rating"
                value={Number(rating?.average ?? 0).toFixed(1)}
                caption="Out of 5 stars"
              />

              <StatCard
                label="Rating responses"
                value={ratingDistribution.reduce(
                  (sum, item) => sum + item.count,
                  0,
                )}
                caption="Valid ratings received"
              />
            </>
          ) : isRanking ? (
            <StatCard
              label="Ranked options"
              value={rankingResults.length}
              caption="Options being ranked"
            />
          ) : isSurvey ? (
            <StatCard
              label="Survey questions"
              value={surveyQuestions.length}
              caption="Questions in this survey"
            />
          ) : isTextActivity ? (
            <StatCard
              label="Written responses"
              value={textResponses.length}
              caption="Submissions received"
            />
          ) : isMultipleChoice ? (
            <StatCard
              label="Questions"
              value={questionResults.length || poll?.questions?.length || 0}
              caption="Questions in this activity"
            />
          ) : (
            <StatCard
              label="Answer options"
              value={results?.options?.length ?? 0}
              caption="Available choices"
            />
          )}

          <StatCard
            label="Connection"
            value={connectionStatus === 'connected' ? 'Live' : 'Offline'}
            caption="WebSocket status"
          />
        </div>

        {/* MULTIPLE CHOICE AND QUIZ */}
        {isQuestionBased && (
          <div className="results-section">
            <div className="results-heading">
              <div>
                <h3>
                  {isQuiz ? 'Quiz question results' : 'Question results'}
                </h3>
                <p>
                  {isQuiz
                    ? 'See the answer distribution and performance for each question.'
                    : 'See how your audience responded to each question.'}
                </p>
              </div>

              <span className="count-pill">
                {totalVotes} participants
              </span>
            </div>

            {questionResults.length > 0 ? (
              <div className="survey-results-list">
                {questionResults.map((question, questionIndex) => {
                  const options = question.options ?? []

                  const questionTotal = options.reduce(
                    (sum, option) => sum + (option.vote_count ?? 0),
                    0,
                  )

                  const questionQuiz = question.quiz

                  const questionCorrect =
                    questionQuiz?.correct_answers ?? 0

                  const questionIncorrect =
                    questionQuiz?.incorrect_answers ?? 0

                  const questionAccuracy =
                    questionQuiz?.accuracy ?? 0

                  // With multiple selections, percentages represent
                  // the share of all selections for this question.
                  const percentageTotal =
                    isMultipleChoice &&
                    poll?.settings?.allow_multiple_answers
                      ? questionTotal
                      : questionTotal || totalVotes

                  return (
                    <article
                      className="survey-result-question"
                      key={question.question_id}
                      style={{
                        padding: '22px 0',
                        borderBottom:
                          '1px solid var(--border-color, #e5e7eb)',
                      }}
                    >
                      <div className="results-heading">
                        <div>
                          <span className="stat-caption">
                            QUESTION {String(questionIndex + 1).padStart(2, '0')}
                          </span>

                          <h3>{question.question_text}</h3>

                          <p>
                            {questionTotal} recorded answer
                            {questionTotal === 1 ? '' : 's'}
                          </p>
                        </div>

                        <span className="count-pill">
                          {options.length} options
                        </span>
                      </div>

                      {isQuiz && questionQuiz && (
                        <div className="stats-grid">
                          <StatCard
                            label="Correct"
                            value={questionCorrect}
                            caption="Correct answers"
                          />

                          <StatCard
                            label="Incorrect"
                            value={questionIncorrect}
                            caption="Incorrect answers"
                          />

                          <StatCard
                            label="Accuracy"
                            value={`${Number(questionAccuracy).toFixed(1)}%`}
                            caption="Question accuracy"
                          />

                          <StatCard
                            label="Score"
                            value={questionQuiz.total_score ?? 0}
                            caption="Points earned"
                          />
                        </div>
                      )}

                      {options.length > 0 ? (
                        <div className="options-list">
                          {options.map((option, optionIndex) => {
                            const percentage = getPercentage(
                              option.vote_count,
                              percentageTotal,
                            )

                            return (
                              <div
                                className="option-item"
                                key={option.option_id}
                              >
                                <div className="option-info">
                                  <div className="option-name">
                                    <span className="option-number">
                                      {String(optionIndex + 1).padStart(2, '0')}
                                    </span>

                                    <strong>{option.option_text}</strong>
                                  </div>

                                  <div className="option-votes">
                                    <strong>{option.vote_count}</strong>
                                    <span>{percentage}%</span>
                                  </div>
                                </div>

                                <div
                                  className="progress-track"
                                  role="progressbar"
                                  aria-valuenow={percentage}
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  aria-label={`${option.option_text}: ${percentage}%`}
                                >
                                  <div
                                    className={`progress-fill progress-${optionIndex % 4}`}
                                    style={{ width: `${percentage}%` }}
                                  />
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <EmptyResults
                          title="No answers yet"
                          message="Answer selections for this question will appear here when someone responds."
                        />
                      )}
                    </article>
                  )
                })}
              </div>
            ) : (
              // Backward compatibility for polls created before
              // the multi-question structure was introduced.
              <div className="results-layout">
                <div className="results-section">
                  <div className="results-heading">
                    <div>
                      <h3>
                        {isQuiz ? 'Answer breakdown' : 'Voting breakdown'}
                      </h3>
                      <p>Distribution of audience responses</p>
                    </div>

                    <span className="count-pill">
                      {totalVotes} responses
                    </span>
                  </div>

                  {(results?.options ?? []).length > 0 ? (
                    <div className="options-list">
                      {results.options.map((option, index) => {
                        const percentage = getPercentage(
                          option.vote_count,
                          totalVotes,
                        )

                        return (
                          <div
                            className="option-item"
                            key={option.option_id}
                          >
                            <div className="option-info">
                              <div className="option-name">
                                <span className="option-number">
                                  {String(index + 1).padStart(2, '0')}
                                </span>

                                <strong>{option.option_text}</strong>
                              </div>

                              <div className="option-votes">
                                <strong>{option.vote_count}</strong>
                                <span>{percentage}%</span>
                              </div>
                            </div>

                            <div className="progress-track">
                              <div
                                className={`progress-fill progress-${index % 4}`}
                                style={{ width: `${percentage}%` }}
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <EmptyResults
                      title="No responses yet"
                      message="Answer selections will appear here when someone votes."
                    />
                  )}
                </div>

                <aside className="distribution">
                  <h3>{isQuiz ? 'Answer distribution' : 'Distribution'}</h3>

                  <Donut segments={optionSegments} total={totalVotes} />

                  <ul className="legend">
                    {(results?.options ?? []).map((option, index) => (
                      <li key={option.option_id}>
                        <span
                          className="legend-dot"
                          style={{
                            background:
                              OPTION_COLORS[index % OPTION_COLORS.length],
                          }}
                        />

                        <span className="legend-text">
                          {option.option_text}
                        </span>

                        <strong>
                          {getPercentage(option.vote_count, totalVotes)}%
                        </strong>
                      </li>
                    ))}
                  </ul>
                </aside>
              </div>
            )}
          </div>
        )}

        {/* WORD CLOUD */}
        {isWordCloud && (
          <div className="results-section wordcloud-results">
            <div className="results-heading">
              <div>
                <h3>Audience Word Cloud</h3>
                <p>The words your audience submitted most often</p>
              </div>

              <span className="count-pill">
                {totalVotes} responses
              </span>
            </div>

            {wordCloud.length > 0 ? (
              <>
                <div className="wordcloud-display">
                  {wordCloud.map((item, index) => {
                    const fontSize =
                      16 + (item.count / maxWordCount) * 30

                    return (
                      <span
                        key={`${item.word}-${index}`}
                        className={`wordcloud-word wordcloud-color-${index % 5}`}
                        style={{ fontSize: `${fontSize}px` }}
                        title={`${item.count} submission${item.count === 1 ? '' : 's'}`}
                      >
                        {item.word}
                      </span>
                    )
                  })}
                </div>

                <div className="wordcloud-frequency">
                  <h3>Word frequency</h3>

                  {wordCloud.map((item, index) => (
                    <div
                      className="option-item"
                      key={`${item.word}-count-${index}`}
                    >
                      <div className="option-info">
                        <strong>{item.word}</strong>

                        <div className="option-votes">
                          <strong>{item.count}</strong>
                          <span>
                            {getPercentage(item.count, totalVotes)}%
                          </span>
                        </div>
                      </div>

                      <div className="progress-track">
                        <div
                          className={`progress-fill progress-${index % 4}`}
                          style={{
                            width: `${(item.count / maxWordCount) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <EmptyResults
                title="Waiting for words..."
                message="Submitted audience words will appear here automatically."
              />
            )}
          </div>
        )}

        {/* OPEN TEXT, Q&A AND IDEAS */}
        {isTextActivity && (
          <div className="results-section">
            <div className="results-heading">
              <div>
                <h3>
                  {pollType === 'q_and_a'
                    ? 'Audience Questions'
                    : pollType === 'ideas'
                      ? 'Submitted Ideas'
                      : 'Written Responses'}
                </h3>

                <p>
                  {pollType === 'q_and_a'
                    ? 'Questions submitted by your audience'
                    : pollType === 'ideas'
                      ? 'Ideas shared by participants'
                      : 'Responses submitted by participants'}
                </p>
              </div>

              <span className="count-pill">
                {textResponses.length} responses
              </span>
            </div>

            {textResponses.length > 0 ? (
              <div className="text-response-list">
                {textResponses.map((item, index) => (
                  <article
                    className="option-item"
                    key={`${index}-${item.text}`}
                  >
                    <div className="option-name">
                      <span className="option-number">
                        {String(index + 1).padStart(2, '0')}
                      </span>

                      <strong>{item.text}</strong>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyResults
                title="No responses yet"
                message="Written submissions will appear here when participants respond."
              />
            )}
          </div>
        )}

        {/* RATING */}
        {isRating && (
          <div className="results-section">
            <div className="results-heading">
              <div>
                <h3>Rating Overview</h3>
                <p>See how your audience rated this activity</p>
              </div>

              <span className="count-pill">
                {totalVotes} responses
              </span>
            </div>

            <div className="rating-summary">
              <strong className="rating-average">
                {Number(rating?.average ?? 0).toFixed(1)}
              </strong>

              <div>
                <div className="rating-stars" aria-label="Average rating">
                  {'★'.repeat(
                    Math.round(rating?.average ?? 0),
                  )}
                  {'☆'.repeat(
                    5 - Math.round(rating?.average ?? 0),
                  )}
                </div>

                <p>Average rating out of 5</p>
              </div>
            </div>

            <div className="rating-distribution">
              {ratingDistribution.map((item) => {
                const percentage = getPercentage(
                  item.count,
                  totalVotes,
                )

                return (
                  <div className="option-item" key={item.rating}>
                    <div className="option-info">
                      <strong>
                        {item.rating} {item.rating === 1 ? 'star' : 'stars'}
                      </strong>

                      <div className="option-votes">
                        <strong>{item.count}</strong>
                        <span>{percentage}%</span>
                      </div>
                    </div>

                    <div className="progress-track">
                      <div
                        className="progress-fill progress-0"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* RANKING */}
        {isRanking && (
          <div className="results-section">
            <div className="results-heading">
              <div>
                <h3>Ranking Results</h3>
                <p>
                  Options are ordered by their average ranking position.
                  A lower average position means a better rank.
                </p>
              </div>

              <span className="count-pill">
                {totalVotes} responses
              </span>
            </div>

            {rankingResults.length > 0 ? (
              <div className="ranking-results-list">
                {rankingResults.map((item, index) => (
                  <article
                    className="option-item"
                    key={item.option_id}
                  >
                    <div className="option-info">
                      <div className="option-name">
                        <span className="option-number">
                          {String(index + 1).padStart(2, '0')}
                        </span>

                        <strong>{item.option_text}</strong>
                      </div>

                      <div className="option-votes">
                        <strong>
                          {item.ranked_count > 0
                            ? Number(item.average_position).toFixed(2)
                            : '—'}
                        </strong>

                        <span>Average position</span>
                      </div>
                    </div>

                    <p className="stat-caption">
                      Ranked by {item.ranked_count} participant
                      {item.ranked_count === 1 ? '' : 's'}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyResults
                title="No rankings yet"
                message="Ranking results will appear when participants submit their preferences."
              />
            )}
          </div>
        )}

        {/* SURVEY */}
        {isSurvey && (
          <div className="results-section">
            <div className="results-heading">
              <div>
                <h3>Survey Results</h3>
                <p>Responses grouped by each survey question</p>
              </div>

              <span className="count-pill">
                {totalVotes} submissions
              </span>
            </div>

            {surveyQuestions.length > 0 ? (
              <div className="survey-results-list">
                {surveyQuestions.map((question, questionIndex) => {
                  const questionResult = surveyAnswers.find(
                    (item) => item.question_id === question.id,
                  )

                  const answers = questionResult?.answers ?? []

                  const questionResponseCount = answers.reduce(
                    (sum, item) => sum + item.count,
                    0,
                  )

                  return (
                    <article
                      className="survey-result-question"
                      key={question.id}
                      style={{
                        padding: '20px 0',
                        borderBottom:
                          '1px solid var(--border-color, #e5e7eb)',
                      }}
                    >
                      <div className="results-heading">
                        <div>
                          <span className="stat-caption">
                            QUESTION {questionIndex + 1}
                          </span>

                          <h3>{question.text}</h3>

                          <p>
                            {String(question.type || '').replaceAll('_', ' ')}
                            {' · '}
                            {questionResponseCount} responses
                          </p>
                        </div>
                      </div>

                      {answers.length > 0 ? (
                        <div className="options-list">
                          {answers.map((answer, answerIndex) => {
                            const percentage = getPercentage(
                              answer.count,
                              questionResponseCount,
                            )

                            return (
                              <div
                                className="option-item"
                                key={`${answer.answer}-${answerIndex}`}
                              >
                                <div className="option-info">
                                  <strong>
                                    {formatSurveyAnswer(
                                      answer.answer,
                                      question,
                                    )}
                                  </strong>

                                  <div className="option-votes">
                                    <strong>{answer.count}</strong>
                                    <span>{percentage}%</span>
                                  </div>
                                </div>

                                <div className="progress-track">
                                  <div
                                    className={`progress-fill progress-${answerIndex % 4}`}
                                    style={{
                                      width: `${percentage}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <p className="stat-caption">
                          No answers submitted for this question yet.
                        </p>
                      )}
                    </article>
                  )
                })}
              </div>
            ) : (
              <EmptyResults
                title="Survey questions unavailable"
                message="The poll details did not include the survey questions."
              />
            )}
          </div>
        )}

        <div className="poll-footer">
          <span>Updates automatically when someone responds.</span>
          <span>Powered by LivePulse</span>
        </div>
      </section>
    </AppLayout>
  )
}

export default App
