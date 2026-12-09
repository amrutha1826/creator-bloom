import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  FolderKanban,
  History,
  KeyRound,
  Loader2,
  LogOut,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { LANGUAGE_OPTIONS, PRODUCT_CATEGORIES } from '../constants/studioOptions';
import { useAuth } from '../context/AuthContext';
import { fetchMyProfile, updateMyProfile, UserProfile } from '../services/profileService';
import { listProjects } from '../services/projectsService';
import { listPromptGenerations } from '../services/promptsService';
import './DashboardPage.css';

export const DashboardPage: React.FC = () => {
  const { user, accessToken, logout, isAuthenticating } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [projectCount, setProjectCount] = useState<number | null>(null);
  const [promptCount, setPromptCount] = useState<number | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [primaryCategory, setPrimaryCategory] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('en');
  const [bio, setBio] = useState('');

  const loadProfile = useCallback(async () => {
    if (!accessToken) return;
    setIsLoadingProfile(true);
    setLoadError(null);
    try {
      const data = await fetchMyProfile(accessToken);
      setProfile(data);
      setFullName(data.full_name ?? '');
      setBrandName(data.brand_name ?? '');
      setPrimaryCategory(data.primary_category ?? '');
      setPreferredLanguage(data.preferred_language || 'en');
      setBio(data.bio ?? '');
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load your profile.');
    } finally {
      setIsLoadingProfile(false);
    }
  }, [accessToken]);

  useEffect(() => {
    loadProfile();
    if (!accessToken) return;
    listProjects(accessToken)
      .then((rows) => setProjectCount(rows.length))
      .catch(() => setProjectCount(null));
    listPromptGenerations(accessToken, { limit: 100 })
      .then((rows) => setPromptCount(rows.length))
      .catch(() => setPromptCount(null));
  }, [accessToken, loadProfile]);

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken) return;
    setSaveError(null);
    setSaveSuccess(null);

    if (!fullName.trim()) {
      setSaveError('Full name cannot be empty.');
      return;
    }
    if (bio.trim().length > 500) {
      setSaveError('Bio must be 500 characters or fewer.');
      return;
    }

    setIsSaving(true);
    try {
      const updated = await updateMyProfile(accessToken, {
        full_name: fullName.trim(),
        brand_name: brandName.trim(),
        primary_category: primaryCategory,
        preferred_language: preferredLanguage,
        bio: bio.trim(),
      });
      setProfile(updated);
      setSaveSuccess('Your profile has been updated securely.');
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save profile changes.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const displayName = profile?.full_name || user?.full_name || user?.email || 'Creator';

  return (
    <div className="cb-container cb-dashboard">
      <header className="cb-dashboard-header">
        <div>
          <span className="cb-eyebrow">
            <ShieldCheck size={14} />
            Authenticated Studio Workspace
          </span>
          <h1 className="cb-dashboard-title">Welcome, {displayName}</h1>
          <p className="cb-dashboard-subtitle">
            Manage your creator identity, default product vertical, and account security.
          </p>
        </div>

        <button
          type="button"
          className="cb-btn cb-btn-secondary"
          onClick={handleLogout}
          disabled={isAuthenticating}
        >
          <LogOut size={16} />
          Sign Out
        </button>
      </header>

      <div className="cb-dashboard-grid">
        {/* Profile Editing Card */}
        <section className="cb-dash-card" aria-labelledby="profile-heading">
          <div className="cb-dash-card-header">
            <div>
              <h2 id="profile-heading" className="cb-dash-card-title">
                Creator &amp; Brand Profile
              </h2>
              <p className="cb-dash-card-desc">
                Private to your account via Supabase Row Level Security (RLS).
              </p>
            </div>
          </div>

          {isLoadingProfile ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                paddingBlock: '24px',
                color: 'var(--cb-text-secondary)',
              }}
            >
              <Loader2 size={18} className="cb-spin" />
              <span>Loading your profile…</span>
            </div>
          ) : loadError ? (
            <div className="cb-alert cb-alert-error" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <span>{loadError}</span>
                <div style={{ marginTop: '10px' }}>
                  <button
                    type="button"
                    className="cb-btn cb-btn-secondary"
                    style={{ padding: '7px 14px', fontSize: '0.82rem' }}
                    onClick={loadProfile}
                  >
                    Retry
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <form className="cb-profile-form" onSubmit={handleSaveProfile} noValidate>
              {saveError && (
                <div className="cb-alert cb-alert-error" role="alert">
                  <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>{saveError}</span>
                </div>
              )}

              {saveSuccess && (
                <div className="cb-alert cb-alert-success" role="status">
                  <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>{saveSuccess}</span>
                </div>
              )}

              <div className="cb-profile-row">
                <div className="cb-field">
                  <label htmlFor="profile-fullname" className="cb-field-label">
                    Full name
                  </label>
                  <input
                    id="profile-fullname"
                    type="text"
                    className="cb-input"
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    disabled={isSaving}
                    required
                  />
                </div>

                <div className="cb-field">
                  <label htmlFor="profile-brand" className="cb-field-label">
                    Brand or studio name
                  </label>
                  <input
                    id="profile-brand"
                    type="text"
                    className="cb-input"
                    maxLength={120}
                    placeholder="Optional"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    disabled={isSaving}
                  />
                </div>
              </div>

              <div className="cb-profile-row">
                <div className="cb-field">
                  <label htmlFor="profile-category" className="cb-field-label">
                    Primary product category
                  </label>
                  <select
                    id="profile-category"
                    className="cb-select"
                    value={primaryCategory}
                    onChange={(e) => setPrimaryCategory(e.target.value)}
                    disabled={isSaving}
                  >
                    <option value="">Select a category (all supported)</option>
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="cb-field">
                  <label htmlFor="profile-language" className="cb-field-label">
                    Preferred dialogue language
                  </label>
                  <select
                    id="profile-language"
                    className="cb-select"
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value)}
                    disabled={isSaving}
                  >
                    {LANGUAGE_OPTIONS.map((lang) => (
                      <option key={lang.value} value={lang.value}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="cb-field">
                <label htmlFor="profile-bio" className="cb-field-label">
                  Creative focus / bio
                </label>
                <textarea
                  id="profile-bio"
                  className="cb-textarea"
                  rows={3}
                  maxLength={500}
                  placeholder="Describe your typical UGC style, audience, or external AI video workflow..."
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  disabled={isSaving}
                />
                <span className="cb-field-hint">{bio.length}/500 characters</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
                <button type="submit" className="cb-btn cb-btn-primary" disabled={isSaving}>
                  {isSaving ? (
                    <>
                      <Loader2 size={17} className="cb-spin" />
                      Saving…
                    </>
                  ) : (
                    <>
                      <Save size={17} />
                      Save Profile
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Side Column: Account & Upcoming Phases */}
        <aside className="cb-dash-side-stack">
          <section className="cb-dash-card" aria-labelledby="account-heading">
            <div className="cb-dash-card-header">
              <div>
                <h2 id="account-heading" className="cb-dash-card-title">
                  Account &amp; Security
                </h2>
                <p className="cb-dash-card-desc">Verified via Supabase Auth</p>
              </div>
            </div>

            <dl className="cb-meta-list">
              <div className="cb-meta-item">
                <dt>Email</dt>
                <dd>{profile?.email ?? user?.email}</dd>
              </div>
              <div className="cb-meta-item">
                <dt>Role</dt>
                <dd>{profile?.role ?? 'user'}</dd>
              </div>
              <div className="cb-meta-item">
                <dt>Last updated</dt>
                <dd>
                  {profile?.updated_at
                    ? new Date(profile.updated_at).toLocaleDateString()
                    : '—'}
                </dd>
              </div>
            </dl>

            <div style={{ marginTop: '18px' }}>
              <Link
                to="/reset-password"
                className="cb-btn cb-btn-secondary"
                style={{ width: '100%' }}
              >
                <KeyRound size={16} />
                Update Password
              </Link>
            </div>
          </section>

          <section className="cb-phase-box" aria-label="Prompt Studio Workspace Links">
            <span className="cb-eyebrow">
              <Sparkles size={13} />
              Studio Ready
            </span>
            <h3>AI UGC Prompt Studio</h3>
            <p>
              {projectCount !== null && promptCount !== null
                ? `You have ${projectCount} project${projectCount === 1 ? '' : 's'} and ${promptCount} saved prompt${promptCount === 1 ? '' : 's'}.`
                : 'Craft text prompts for external AI video/image tools, analyze product reference images, and organize prompt history.'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '16px' }}>
              <Link to="/studio" className="cb-btn cb-btn-primary" style={{ width: '100%' }}>
                <Sparkles size={16} />
                Open Prompt Studio
              </Link>
              <Link to="/projects" className="cb-btn cb-btn-secondary" style={{ width: '100%' }}>
                <FolderKanban size={16} />
                Manage Projects
              </Link>
              <Link to="/history" className="cb-btn cb-btn-secondary" style={{ width: '100%' }}>
                <History size={16} />
                View Prompt History
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};
