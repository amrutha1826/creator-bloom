import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  FileText,
  Globe2,
  Hash,
  Layers,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { SystemStatusPill } from '../components/brand/SystemStatusPill';
import { useAuth } from '../context/AuthContext';
import './LandingPage.css';

const BLUEPRINT_MODULES = [
  {
    code: '01',
    title: 'Video Scene & Camera Prompt',
    detail: 'Structured shot list, lighting, pacing, and creator framing text for external AI video tools.',
  },
  {
    code: '02',
    title: 'Dialogue & Hook Direction',
    detail: 'Natural spoken-word script beats designed for multilingual adaptation in upcoming phases.',
  },
  {
    code: '03',
    title: 'Platform Caption & Hashtags',
    detail: 'Scroll-stopping caption angles paired with category-specific discovery tags.',
  },
  {
    code: '04',
    title: 'Reach-Optimization Notes',
    detail: 'Actionable retention cues, hook timing guidance, and organic distribution tips.',
  },
];

const FEATURE_PREVIEWS = [
  {
    icon: FileText,
    tag: 'Text Prompts Only',
    title: 'Precision Prompts for External Video Tools',
    description:
      'Write production-ready text prompts formatted for external AI video generators — specifying lens framing, natural lighting, product placement, and creator pacing without rendering media inside the studio.',
  },
  {
    icon: Hash,
    tag: 'Social Copy',
    title: 'Captions, Hooks & Curated Hashtags',
    description:
      'Pair every video concept with cohesive social media captions, opening hook options, and balanced hashtag sets tailored to short-form discovery feeds.',
  },
  {
    icon: TrendingUp,
    tag: 'Growth Strategy',
    title: 'Reach-Optimization Suggestions',
    description:
      'Receive structured recommendations on first-three-second visual hooks, CTA placement, and format choices to strengthen organic watch time and engagement.',
  },
  {
    icon: Layers,
    tag: 'All Verticals',
    title: 'Built for Every Product Category',
    description:
      'Engineered from day one to support consumer tech, skincare, home goods, food & beverage, wellness, SaaS, pet care, and fashion — never locked into a single niche.',
  },
];

const PRODUCT_CATEGORIES = [
  'Skincare & Beauty',
  'Consumer Tech',
  'Home & Kitchen',
  'Health & Wellness',
  'Food & Beverage',
  'SaaS & Digital Apps',
  'Pet Care',
  'Fashion & Accessories',
  'Fitness & Gear',
];

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Define Your Product & Angle',
    description:
      'Select any product category, creator persona, target audience, and the external AI video tool you plan to use.',
  },
  {
    step: '02',
    title: 'Structure Prompts & Social Copy',
    description:
      'Creator Bloom organizes detailed scene directions, spoken dialogue cues, captions, hashtags, and reach guidance into a single clean brief.',
  },
  {
    step: '03',
    title: 'Produce Externally & Publish',
    description:
      'Copy your structured text prompt into your preferred external AI video platform, then publish with ready-to-use captions and optimization notes.',
  },
];

const ROADMAP_UPCOMING = [
  {
    icon: CheckCircle2,
    title: 'Phase 2 · Supabase Auth & Private Profiles',
    description:
      'Email/password auth, session persistence, password reset, Google OAuth architecture, protected dashboard, and PostgreSQL RLS.',
  },
  {
    icon: Sparkles,
    title: 'Phase 3 · Modular AI Prompt Generation',
    description: 'Swappable LLM provider adapters powering live text prompt and caption synthesis.',
  },
  {
    icon: Compass,
    title: 'Phase 4 · Product Image Analysis',
    description: 'Extract visual cues from uploaded product photos to enrich scene and lighting prompts.',
  },
  {
    icon: Globe2,
    title: 'Phase 5 · Multilingual Dialogue & Saved Library',
    description: 'Localized creator scripts, saved prompt history, and admin workspace controls.',
  },
];

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (location.hash) {
      const targetId = location.hash.replace(/^#/, '');
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [location.hash]);

  return (
    <div id="top" className="cb-page">
      {/* Hero Section */}
      <section className="cb-hero">
        <div className="cb-container cb-hero-grid">
          <div className="cb-hero-copy">
            <span className="cb-eyebrow">
              <Sparkles size={14} />
              AI UGC Prompt Studio · Text-First Architecture
            </span>

            <h1 className="cb-hero-title">
              Thoughtful UGC prompts &amp; social copy, <em>designed to bloom.</em>
            </h1>

            <p className="cb-hero-subtitle">
              Creator Bloom crafts structured, production-ready text prompts for external AI
              video-generation tools alongside social media captions, hashtags, and
              reach-optimization suggestions — across every product category.
            </p>

            <div className="cb-hero-actions">
              <Link to={user ? '/dashboard' : '/signup'} className="cb-btn cb-btn-primary">
                {user ? 'Open Dashboard' : 'Create Studio Account'}
                <ArrowRight size={17} />
              </Link>
              <a href="#features" className="cb-btn cb-btn-secondary">
                Preview Studio Capabilities
              </a>
            </div>

            <div className="cb-hero-status">
              <SystemStatusPill />
              <span className="cb-hero-note">
                Text prompts only (no media generation) · Supabase Auth &amp; RLS ready
              </span>
            </div>
          </div>

          {/* Honest Architectural Blueprint Card (No fake AI output) */}
          <aside className="cb-blueprint-card" aria-label="Studio Output Blueprint">
            <div className="cb-blueprint-header">
              <div>
                <span className="cb-blueprint-kicker">Studio Output Architecture</span>
                <h2 className="cb-blueprint-title">What Every Brief Will Deliver</h2>
              </div>
              <span className="cb-blueprint-badge">Phase 3 Engine</span>
            </div>

            <div className="cb-blueprint-list">
              {BLUEPRINT_MODULES.map((item) => (
                <div key={item.code} className="cb-blueprint-item">
                  <span className="cb-blueprint-code">{item.code}</span>
                  <div>
                    <h3 className="cb-blueprint-item-title">{item.title}</h3>
                    <p className="cb-blueprint-item-desc">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="cb-blueprint-footer">
              <span>Output format: Clean copy-ready text</span>
              <span>Categories: All verticals</span>
            </div>
          </aside>
        </div>
      </section>

      {/* Feature Previews */}
      <section id="features" className="cb-section">
        <div className="cb-container">
          <div className="cb-section-header">
            <span className="cb-section-label">Core Capabilities</span>
            <h2 className="cb-section-title">
              Everything behind high-converting UGC, structured in one calm workspace.
            </h2>
            <p className="cb-section-subtitle">
              Built for creators, social teams, and e-commerce brands who rely on external AI
              video generators and need clear, repeatable creative direction.
            </p>
          </div>

          <div className="cb-features-grid">
            {FEATURE_PREVIEWS.map((feature) => {
              const Icon = feature.icon;
              return (
                <article key={feature.title} className="cb-feature-card">
                  <div className="cb-feature-top">
                    <div className="cb-feature-icon" aria-hidden="true">
                      <Icon size={20} />
                    </div>
                    <span className="cb-feature-tag">{feature.tag}</span>
                  </div>
                  <h3 className="cb-feature-title">{feature.title}</h3>
                  <p className="cb-feature-desc">{feature.description}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Supported Categories */}
      <section id="categories" className="cb-categories-band">
        <div className="cb-container cb-categories-inner">
          <div className="cb-categories-copy">
            <span className="cb-section-label">Universal Coverage</span>
            <h2 className="cb-categories-title">Beyond fashion — built for every product shelf.</h2>
            <p className="cb-categories-desc">
              Whether you are launching a minimalist serum, a smart desk lamp, specialty coffee, or
              a B2B productivity app, Creator Bloom adapts prompt structure and tone to the product.
            </p>
          </div>
          <div className="cb-categories-pills" aria-label="Supported product categories">
            {PRODUCT_CATEGORIES.map((category) => (
              <span key={category} className="cb-category-pill">
                {category}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="cb-section cb-section-beige">
        <div className="cb-container">
          <div className="cb-section-header">
            <span className="cb-section-label">How It Works</span>
            <h2 className="cb-section-title">From product idea to external video tool in three steps.</h2>
            <p className="cb-section-subtitle">
              A focused, text-first workflow that keeps creative control in your hands while saving
              hours of prompt drafting and social copywriting.
            </p>
          </div>

          <div className="cb-steps-grid">
            {HOW_IT_WORKS_STEPS.map((item) => (
              <article key={item.step} className="cb-step-card">
                <span className="cb-step-number">Step {item.step}</span>
                <h3 className="cb-step-title">{item.title}</h3>
                <p className="cb-step-desc">{item.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Architecture & Roadmap */}
      <section id="roadmap" className="cb-section">
        <div className="cb-container">
          <div className="cb-roadmap-shell">
            <div className="cb-roadmap-intro">
              <span className="cb-section-label">Phased Rollout</span>
              <h2 className="cb-section-title">
                Phase 2 authentication is built. Here is the full studio roadmap.
              </h2>
              <p className="cb-roadmap-desc">
                The frontend shell, FastAPI backend, Supabase authentication, PostgreSQL Row Level
                Security, and user profile dashboard are integrated. Next phases will unlock modular
                AI prompt generation, image analysis, and saved prompt libraries.
              </p>
            </div>

            <div className="cb-roadmap-grid">
              {ROADMAP_UPCOMING.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="cb-roadmap-item">
                    <div className="cb-roadmap-icon" aria-hidden="true">
                      <Icon size={18} />
                    </div>
                    <div>
                      <h3 className="cb-roadmap-item-title">{item.title}</h3>
                      <p className="cb-roadmap-item-desc">{item.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="cb-cta-band">
        <div className="cb-container">
          <div className="cb-cta-card">
            <span className="cb-eyebrow">Creator Bloom · Phase 2</span>
            <h2 className="cb-cta-title">
              Ready for structured UGC prompts without the creative guesswork.
            </h2>
            <p className="cb-cta-subtitle">
              Create your Creator Bloom account, configure your brand profile, and prepare your
              workspace as prompt synthesis modules come online in Phase 3.
            </p>
            <div className="cb-cta-actions">
              <Link to={user ? '/dashboard' : '/signup'} className="cb-btn cb-btn-primary">
                {user ? 'Go to Dashboard' : 'Create Account'}
                <ArrowRight size={16} />
              </Link>
              <Link to="/login" className="cb-btn cb-btn-secondary">
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
