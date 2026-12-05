import { Icon, Logo } from './Icons'
import './Layout.css'

function AppLayout({ active, topbarRight, children }) {
  let host = null

  try {
    host = JSON.parse(localStorage.getItem('livepulse-host') || 'null')
  } catch {
    host = null
  }

  const hostName = host?.name || 'Host'
  const hostEmail = host?.email || ''
  const avatarLetter = hostName.charAt(0).toUpperCase()
  const handleLogout = () => {
    localStorage.removeItem('livepulse-host-token')
    localStorage.removeItem('livepulse-host')

    window.location.href = '/login'
  }

  const navItem = (key, href, icon, label) => (
    <a
      className={`nav-item ${active === key ? 'active' : ''}`}
      href={href}
      aria-current={active === key ? 'page' : undefined}
    >
      <Icon name={icon} size={20} />
      <span>{label}</span>
    </a>
  )

  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="/">
          <Logo />
          <span>LivePulse</span>
        </a>

        <nav className="nav" aria-label="Main">
          {navItem('home', '/', 'home', 'Home')}
          {navItem('polls', '/#my-polls', 'polls', 'My Polls')}
          {navItem('create', '/create', 'plus', 'Create Poll')}
        </nav>

        <div className="sidebar-user">
          <span className="avatar">{avatarLetter}</span>
          <span className="sidebar-user-text">
            <strong>{hostName}</strong>
            <small>{hostEmail}</small>
          </span>
          <button 
            type="button"
            className="logout-button"
            onClick={handleLogout}
            title="Log out"
            aria-label="Log out"
          >
          <span style={{ fontSize: 20 }}>↪</span>          </button>
        </div>
      </aside>

      <div className="shell-body">
        <header className="shell-topbar">{topbarRight}</header>
        <main className="shell-main">{children}</main>
      </div>
    </div>
  )
}

export default AppLayout
