import { useState } from 'react'
import { Icon } from './Icons'
import './AuthPage.css'

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || ''
).replace(/\/$/, '')

function AuthPage({ mode = 'login', onAuthenticated }) {
  const [isSignup, setIsSignup] = useState(mode === 'signup')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const switchMode = (signup) => {
    setIsSignup(signup)
    setError('')
    setPassword('')

    const path = signup ? '/signup' : '/login'
    window.history.pushState({}, '', path)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    if (isSignup && !name.trim()) {
      setError('Please enter your name.')
      return
    }

    if (!email.trim() || !password) {
      setError('Please enter your email and password.')
      return
    }

    setLoading(true)

    try {
      const endpoint = isSignup
        ? '/api/auth/signup'
        : '/api/auth/login'

      const body = isSignup
        ? { name: name.trim(), email: email.trim(), password }
        : { email: email.trim(), password }

      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      })

      const data = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(
          data.error || data.message || 'Authentication failed. Please try again.',
        )
      }

      if (!data.token || !data.host) {
        throw new Error('Invalid response from the server. Please try again.')
      }

      localStorage.setItem('livepulse-host-token', data.token)
      localStorage.setItem('livepulse-host', JSON.stringify(data.host))

      if (onAuthenticated) {
        onAuthenticated()
      } else {
        window.history.pushState({}, '', '/')
        window.dispatchEvent(new PopStateEvent('popstate'))
      }
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-background-glow auth-glow-one" />
      <div className="auth-background-glow auth-glow-two" />

      <section className="auth-container">
        <div className="auth-brand">
          <div className="auth-brand-icon">
            <Icon name="polls" size={25} />
          </div>
          <span>Live<span>Pulse</span></span>
        </div>

        <div className="auth-card">
          <div className="auth-heading">
            <span className="auth-eyebrow">
              HOST ACCESS
            </span>

            <h1>
              {isSignup
                ? 'Create your account'
                : 'Welcome back'}
            </h1>

            <p>
              {isSignup
                ? 'Sign up to create polls and engage your audience.'
                : 'Log in to manage your polls and view live results.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            {isSignup && (
              <div className="auth-field">
                <label htmlFor="host-name">Full name</label>
                <input
                  id="host-name"
                  type="text"
                  placeholder="Enter your name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  required
                />
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="host-email">Email address</label>
              <input
                id="host-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />
            </div>

            <div className="auth-field">
              <label htmlFor="host-password">Password</label>

              <div className="auth-password-wrap">
                <input
                  id="host-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={
                    isSignup ? 'new-password' : 'current-password'
                  }
                  required
                />

                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  <Icon
                    name={showPassword ? 'eye-off' : 'eye'}
                    size={18}
                  />
                </button>
              </div>
            </div>

            {error && (
              <div className="auth-error" role="alert">
                <Icon name="alert-circle" size={17} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="auth-submit"
              disabled={loading}
            >
              {loading
                ? 'Please wait...'
                : isSignup
                  ? 'Create account'
                  : 'Log in'}

              {!loading && <Icon name="arrow" size={18} />}
            </button>
          </form>

          <div className="auth-switch">
            {isSignup
              ? 'Already have an account?'
              : "Don't have an account?"}

            <button
              type="button"
              onClick={() => switchMode(!isSignup)}
            >
              {isSignup ? 'Log in' : 'Sign up'}
            </button>
          </div>
        </div>

        <p className="auth-footer">
          <span className="auth-footer-dot" />
          A better way to bring every voice together.
        </p>
      </section>
    </main>
  )
}

export default AuthPage
