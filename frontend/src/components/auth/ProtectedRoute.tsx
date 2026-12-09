import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const ProtectedRoute: React.FC = () => {
  const { user, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div
        className="cb-container"
        style={{
          minHeight: '60vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '12px',
            padding: '16px 24px',
            borderRadius: 'var(--cb-radius-lg)',
            backgroundColor: 'var(--cb-white)',
            border: '1px solid var(--cb-border-subtle)',
            boxShadow: 'var(--cb-shadow-sm)',
            color: 'var(--cb-text-secondary)',
            fontSize: '0.9375rem',
            fontWeight: 500,
          }}
        >
          <Loader2 size={18} className="cb-spin" />
          <span>Verifying your Creator Bloom session…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <Outlet />;
};
