// Display-only constants and helpers (no app logic).

export const OPTION_COLORS = ['#8b6bff', '#4f8cff', '#2dd4bf', '#ec5fa8']

// Poll formats shown on the home screen.
export const POLL_TYPES = [
  {
    key: 'multiple_choice',
    icon: 'choice',
    tone: 'violet',
    title: 'Multiple Choice',
    text: 'Let people choose one or multiple options',
    href: '/create?type=multiple_choice',
  },
  {
    key: 'quiz',
    icon: 'trophy',
    tone: 'orange',
    title: 'Quiz',
    text: 'Test knowledge with automatic scoring',
    href: '/create?type=quiz',
  },
  {
    key: 'cloud',
    icon: 'cloud',
    tone: 'indigo',
    title: 'Word Cloud',
    text: 'Discover common themes',
    href: '/create?type=word_cloud',
  },
  {
    key: 'text',
    icon: 'text',
    tone: 'teal',
    title: 'Open Text',
    text: 'Gather written responses',
    href: '/create?type=open_text',
  },
  {
    key: 'qa',
    icon: 'qa',
    tone: 'blue',
    title: 'Audience Q&A',
    text: 'Collect audience questions',
    href: '/create?type=q_and_a',
  },
  {
    key: 'idea',
    icon: 'idea',
    tone: 'lime',
    title: 'Ideas',
    text: 'Brainstorm together',
    href: '/create?type=ideas',
  },
  {
    key: 'ranking',
    icon: 'ranking',
    tone: 'pink',
    title: 'Ranking',
    text: 'Put choices in preference order',
    href: '/create?type=ranking',
  },
  {
    key: 'rating',
    icon: 'star',
    tone: 'amber',
    title: 'Rating',
    text: 'Rate something from 1 to 5',
    href: '/create?type=rating',
  },
  {
    key: 'survey',
    icon: 'survey',
    tone: 'sky',
    title: 'Survey',
    text: 'Ask multiple questions in one activity',
    href: '/create?type=survey',
  },
]


export function timeAgo(date) {
  if (!date) return 'recently'

  const seconds = Math.max(0, (Date.now() - new Date(date).getTime()) / 1000)

  if (seconds < 60) return 'just now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  if (seconds < 86400 * 30) return `${Math.floor(seconds / 86400)}d ago`

  return new Date(date).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}
