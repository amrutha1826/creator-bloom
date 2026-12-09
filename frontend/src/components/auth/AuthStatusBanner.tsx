import React from 'react';
import { AlertCircle } from 'lucide-react';
import { AuthStatusResponse } from '../../services/authService';

interface AuthStatusBannerProps {
  authStatus: AuthStatusResponse | null;
}

export const AuthStatusBanner: React.FC<AuthStatusBannerProps> = ({ authStatus }) => {
  if (!authStatus || authStatus.supabase_configured) {
    return null;
  }

  return (
    <div className="cb-alert cb-alert-warn" role="status">
      <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
      <div>
        <strong>Supabase credentials not configured yet.</strong>
        <p style={{ margin: '4px 0 0', fontSize: '0.84rem', lineHeight: 1.5 }}>
          Authentication is wired to Supabase Auth and awaits credentials. Add{' '}
          <code>SUPABASE_URL</code> and <code>SUPABASE_ANON_KEY</code> to{' '}
          <code>backend/.env</code> (and <code>VITE_SUPABASE_*</code> to{' '}
          <code>frontend/.env</code>), then apply{' '}
          <code>supabase/migrations/0001_create_profiles.sql</code>.
        </p>
      </div>
    </div>
  );
};
