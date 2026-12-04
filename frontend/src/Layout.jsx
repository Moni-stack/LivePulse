import { Icon, Logo } from './Icons'
import './Layout.css'

// Presentational app frame: sidebar navigation + top bar + content area.
function AppLayout({ active, topbarRight, children }) {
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
          <span className="avatar">D</span>
          <span className="sidebar-user-text">
            <strong>Demo user</strong>
            <small>local-demo-user</small>
          </span>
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
