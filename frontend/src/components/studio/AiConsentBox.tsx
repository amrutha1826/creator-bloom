import React from 'react';
import { ShieldAlert } from 'lucide-react';

interface AiConsentBoxProps {
  id: string;
  disclosure: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
}

export const AiConsentBox: React.FC<AiConsentBoxProps> = ({
  id,
  disclosure,
  checked,
  onChange,
  disabled = false,
  label = 'I understand and consent to sending this data to the configured AI provider for this request.',
}) => {
  return (
    <div className="cb-consent-box">
      <div className="cb-consent-head">
        <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: '2px', color: 'var(--cb-pink-600)' }} />
        <div>
          <strong className="cb-consent-title">AI Data-Use &amp; Free Tier Privacy Notice</strong>
          <p className="cb-consent-text">{disclosure}</p>
        </div>
      </div>

      <label htmlFor={id} className="cb-consent-check">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          disabled={disabled}
        />
        <span>{label}</span>
      </label>
    </div>
  );
};
