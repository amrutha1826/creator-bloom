import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  FolderKanban,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { CreatorBloomLogo } from '../brand/CreatorBloomLogo';
import './Navbar.css';

const PUBLIC_NAV_ITEMS = [
  { label: 'Capabilities', hash: 'features' },
  { label: 'How It Works', hash: 'how-it-works' },
  { label: 'Categories', hash: 'categories' },
  { label: 'Roadmap', hash: 'roadmap' },
];

const WORKSPACE_NAV_ITEMS = [
  { label: 'Prompt Studio', to: '/studio', icon: Sparkles },
  { label: 'Projects', to: '/projects', icon: FolderKanban },
  { label: 'Prompt History', to: '/history', icon: History },
  { label: 'Profile', to: '/dashboard', icon: LayoutDashboard },
];

export const Navbar: React.FC = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout, isAuthenticating } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleSectionClick = (hash: string) => {
    setMobileOpen(false);
    if (location.pathname === '/') {
      const el = document.getElementById(hash);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    navigate(`/#${hash}`);
  };

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    navigate('/login');
  };

  return (
    <header className="cb-navbar">
      <div className="cb-container cb-navbar-inner">
        <Link to="/" className="cb-navbar-brand" aria-label="Creator Bloom Home">
          <CreatorBloomLogo showTagline />
        </Link>

        <nav className="cb-nav-links" aria-label="Primary navigation">
          {user
            ? WORKSPACE_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`cb-nav-link cb-nav-workspace-link ${isActive ? 'cb-nav-link-active' : ''}`}
                  >
                    <Icon size={15} />
                    <span>{item.label}</span>
                  </Link>
                );
              })
            : PUBLIC_NAV_ITEMS.map((item) => (
                <button
                  key={item.hash}
                  type="button"
                  className="cb-nav-link cb-nav-link-btn"
                  onClick={() => handleSectionClick(item.hash)}
                >
                  {item.label}
                </button>
              ))}
        </nav>

        <div className="cb-nav-actions">
          {user ? (
            <button
              type="button"
              className="cb-btn cb-btn-secondary cb-nav-cta"
              onClick={handleLogout}
              disabled={isAuthenticating}
            >
              <LogOut size={15} />
              Sign Out
            </button>
          ) : (
            <>
              <Link to="/login" className="cb-nav-link cb-nav-signin">
                Sign In
              </Link>
              <Link to="/signup" className="cb-btn cb-btn-primary cb-nav-cta">
                Get Started
                <ArrowRight size={16} />
              </Link>
            </>
          )}

          <button
            type="button"
            className="cb-mobile-toggle"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="cb-mobile-drawer">
          <div className="cb-container cb-mobile-drawer-inner">
            {user ? (
              <>
                {WORKSPACE_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className="cb-mobile-link cb-nav-workspace-link"
                      onClick={() => setMobileOpen(false)}
                    >
                      <Icon size={16} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
                <button
                  type="button"
                  className="cb-btn cb-btn-primary"
                  onClick={handleLogout}
                  disabled={isAuthenticating}
                >
                  <LogOut size={16} />
                  Sign Out
                </button>
              </>
            ) : (
              <>
                {PUBLIC_NAV_ITEMS.map((item) => (
                  <button
                    key={item.hash}
                    type="button"
                    className="cb-mobile-link cb-nav-link-btn"
                    onClick={() => handleSectionClick(item.hash)}
                  >
                    {item.label}
                  </button>
                ))}
                <Link
                  to="/login"
                  className="cb-btn cb-btn-secondary"
                  onClick={() => setMobileOpen(false)}
                >
                  Sign In
                </Link>
                <Link
                  to="/signup"
                  className="cb-btn cb-btn-primary"
                  onClick={() => setMobileOpen(false)}
                >
                  Get Started
                  <ArrowRight size={16} />
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
