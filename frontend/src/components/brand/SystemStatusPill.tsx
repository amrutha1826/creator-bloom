import React, { useEffect, useState } from 'react';
import { fetchBackendHealth, HealthStatusResponse } from '../../services/healthService';

type ConnectionState = 'checking' | 'connected' | 'unavailable';

export const SystemStatusPill: React.FC = () => {
  const [state, setState] = useState<ConnectionState>('checking');
  const [health, setHealth] = useState<HealthStatusResponse | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetchBackendHealth(controller.signal)
      .then((data) => {
        setHealth(data);
        setState(data.status === 'ok' ? 'connected' : 'unavailable');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setState('unavailable');
      });

    return () => controller.abort();
  }, []);

  const label =
    state === 'checking'
      ? 'Checking API connection…'
      : state === 'connected' && health
        ? `API Connected · ${health.service} v${health.version}`
        : 'Backend API offline (start FastAPI on port 8000)';

  const isOk = state === 'connected';
  const isChecking = state === 'checking';

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 14px',
        borderRadius: 'var(--cb-radius-pill)',
        fontSize: '0.8125rem',
        fontWeight: 500,
        backgroundColor: isOk
          ? 'var(--cb-status-ok-bg)'
          : isChecking
            ? 'var(--cb-white)'
            : 'var(--cb-status-warn-bg)',
        color: isOk
          ? 'var(--cb-status-ok-text)'
          : isChecking
            ? 'var(--cb-text-secondary)'
            : 'var(--cb-status-warn-text)',
        border: '1px solid var(--cb-border-subtle)',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: '8px',
          height: '8px',
          borderRadius: '50%',
          backgroundColor: isOk
            ? 'var(--cb-status-ok-dot)'
            : isChecking
              ? 'var(--cb-pink-300)'
              : '#c97b36',
          flexShrink: 0,
        }}
      />
      <span>{label}</span>
    </div>
  );
};
