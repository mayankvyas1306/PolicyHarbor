import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { BarChart3, BookOpen, LogOut, MessageSquare } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import Brand from './Brand'

export default function AppShell() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="app-layout">
      <header className="harbor-header">
        <div className="harbor-header-inner">
          <Link to="/chat" aria-label="PolicyHarbor home"><Brand /></Link>
          <nav className="harbor-nav" aria-label="Main navigation">
            <NavLink to="/chat"><MessageSquare size={17} aria-hidden="true" />Chat</NavLink>
            {user?.role === 'admin' && (
              <>
                <NavLink to="/admin/documents"><BookOpen size={17} aria-hidden="true" />Documents</NavLink>
                <NavLink to="/admin/insights"><BarChart3 size={17} aria-hidden="true" />Insights</NavLink>
              </>
            )}
          </nav>
          <div className="harbor-account">
            <span title={user?.email}>{user?.email}</span>
            <button
              type="button"
              aria-label="Log out"
              title="Log out"
              onClick={() => { logout(); navigate('/login') }}
            ><LogOut size={18} /></button>
          </div>
        </div>
      </header>
      <main className="harbor-main"><Outlet /></main>
    </div>
  )
}
