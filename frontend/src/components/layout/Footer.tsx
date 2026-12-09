import React from 'react';
import { Link } from 'react-router-dom';
import { CreatorBloomLogo } from '../brand/CreatorBloomLogo';
import { SystemStatusPill } from '../brand/SystemStatusPill';
import './Footer.css';

export const Footer: React.FC = () => {
  const year = new Date().getFullYear();

  return (
    <footer className="cb-footer">
      <div className="cb-container">
        <div className="cb-footer-top">
          <div className="cb-footer-brand">
            <CreatorBloomLogo size="sm" showTagline />
            <p className="cb-footer-desc">
              A text-first AI UGC Prompt Studio crafted for modern creators and brands across every
              product category. Structured prompts for external AI video tools, paired with social
              captions, hashtags, and reach strategy.
            </p>
          </div>

          <div className="cb-footer-columns">
            <div className="cb-footer-col">
              <h3 className="cb-footer-heading">Platform</h3>
              <Link to="/#features">Capabilities</Link>
              <Link to="/#how-it-works">How It Works</Link>
              <Link to="/#categories">Product Categories</Link>
              <Link to="/#roadmap">Phase Roadmap</Link>
            </div>

            <div className="cb-footer-col">
              <h3 className="cb-footer-heading">Workspace</h3>
              <Link to="/studio">Prompt Studio</Link>
              <Link to="/projects">Projects</Link>
              <Link to="/history">Prompt History</Link>
              <Link to="/dashboard">Profile &amp; Account</Link>
            </div>
          </div>
        </div>

        <div className="cb-footer-bottom">
          <p className="cb-footer-copy">
            &copy; {year} Creator Bloom — AI UGC Prompt Studio. Text prompts &amp; social copy only.
          </p>
          <SystemStatusPill />
        </div>
      </div>
    </footer>
  );
};
