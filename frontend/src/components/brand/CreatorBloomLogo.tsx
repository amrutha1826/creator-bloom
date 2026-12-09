import React from 'react';

interface CreatorBloomLogoProps {
  size?: 'sm' | 'md';
  showTagline?: boolean;
}

export const CreatorBloomLogo: React.FC<CreatorBloomLogoProps> = ({
  size = 'md',
  showTagline = false,
}) => {
  const iconSize = size === 'sm' ? 30 : 36;

  return (
    <span className="cb-logo" style={{ display: 'inline-flex', alignItems: 'center', gap: '11px' }}>
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="cb-petal-grad" x1="6" y1="4" x2="34" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E07A96" />
            <stop offset="100%" stopColor="#A83C5C" />
          </linearGradient>
          <linearGradient id="cb-bg-grad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF6F8" />
            <stop offset="100%" stopColor="#F3ECE4" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="38" height="38" rx="12" fill="url(#cb-bg-grad)" stroke="#EFC6D2" strokeWidth="1.2" />
        {/* Four balanced editorial petals forming a bloom */}
        <path
          d="M20 8.5C22.4 11.4 22.8 15.2 20 18.2C17.2 15.2 17.6 11.4 20 8.5Z"
          fill="url(#cb-petal-grad)"
        />
        <path
          d="M20 31.5C17.6 28.6 17.2 24.8 20 21.8C22.8 24.8 22.4 28.6 20 31.5Z"
          fill="url(#cb-petal-grad)"
          opacity="0.88"
        />
        <path
          d="M8.5 20C11.4 17.6 15.2 17.2 18.2 20C15.2 22.8 11.4 22.4 8.5 20Z"
          fill="url(#cb-petal-grad)"
          opacity="0.88"
        />
        <path
          d="M31.5 20C28.6 22.4 24.8 22.8 21.8 20C24.8 17.2 28.6 17.6 31.5 20Z"
          fill="url(#cb-petal-grad)"
        />
        <circle cx="20" cy="20" r="2.6" fill="#C44F71" />
      </svg>

      <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
        <span
          style={{
            fontFamily: 'var(--cb-font-display)',
            fontSize: size === 'sm' ? '1.35rem' : '1.55rem',
            fontWeight: 700,
            letterSpacing: '-0.02em',
            color: 'var(--cb-text-primary)',
          }}
        >
          Creator <span style={{ color: 'var(--cb-pink-500)', fontStyle: 'italic' }}>Bloom</span>
        </span>
        {showTagline && (
          <span
            style={{
              fontSize: '0.6875rem',
              fontWeight: 600,
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              color: 'var(--cb-text-muted)',
              marginTop: '2px',
            }}
          >
            AI UGC Prompt Studio
          </span>
        )}
      </span>
    </span>
  );
};
