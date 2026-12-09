import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  FolderPlus,
  History,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { AiConsentBox } from '../components/studio/AiConsentBox';
import { PromptOutputViewer } from '../components/studio/PromptOutputViewer';
import { ReferenceImageUploader } from '../components/studio/ReferenceImageUploader';
import {
  ASPECT_RATIOS,
  CREATOR_TONES,
  LANGUAGE_OPTIONS,
  OUTPUT_MODES,
  PRODUCT_CATEGORIES,
  TARGET_TOOLS,
  UGC_STYLES,
  VIDEO_GENERATION_MODES,
} from '../constants/studioOptions';
import { useAuth } from '../context/AuthContext';
import { fetchMyProfile } from '../services/profileService';
import { createProject, listProjects, ProjectRecord } from '../services/projectsService';
import {
  AspectRatio,
  fetchStudioStatus,
  GeneratedUGCPack,
  generateStudioPrompts,
  OutputMode,
  PromptGenerationRecord,
  ReferenceImageAnalysis,
  StudioStatusResponse,
  VideoGenerationMode,
} from '../services/studioService';
import './StudioPages.css';

interface StudioLocationState {
  loadGeneration?: PromptGenerationRecord;
}

export const StudioPage: React.FC = () => {
  const { accessToken } = useAuth();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const loadedGeneration = (location.state as StudioLocationState | null)?.loadGeneration;

  const [studioStatus, setStudioStatus] = useState<StudioStatusResponse | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);

  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [showNewProjectForm, setShowNewProjectForm] = useState(false);
  const [newProjTitle, setNewProjTitle] = useState('');
  const [newProjProduct, setNewProjProduct] = useState('');
  const [newProjCategory, setNewProjCategory] = useState<string>(PRODUCT_CATEGORIES[0]);
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);

  // Studio brief fields
  const [title, setTitle] = useState('');
  const [productName, setProductName] = useState('');
  const [productCategory, setProductCategory] = useState<string>(PRODUCT_CATEGORIES[0]);
  const [brandName, setBrandName] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [productDescription, setProductDescription] = useState('');
  const [sellingPointsText, setSellingPointsText] = useState('');
  const [ctaGoal, setCtaGoal] = useState('');

  const [outputMode, setOutputMode] = useState<OutputMode>('full_ugc_bundle');
  const [videoMode, setVideoMode] = useState<VideoGenerationMode>('text_to_video');
  const [targetTool, setTargetTool] = useState<string>('Sora');
  const [ugcStyle, setUgcStyle] = useState<string>('authentic_creator_review');
  const [tone, setTone] = useState<string>('warm_authentic');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [durationSeconds, setDurationSeconds] = useState<number>(15);
  const [durationInput, setDurationInput] = useState<string>('15');
  const [language, setLanguage] = useState<string>('en');
  const [includeEnglishTranslation, setIncludeEnglishTranslation] = useState<boolean>(true);
  const [modelPreference, setModelPreference] = useState<string>('gemini-3.5-flash-lite');

  const [referenceAnalysis, setReferenceAnalysis] = useState<ReferenceImageAnalysis | null>(null);
  const [aiConsent, setAiConsent] = useState<boolean>(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [savedRecord, setSavedRecord] = useState<PromptGenerationRecord | null>(null);
  const [editableOutput, setEditableOutput] = useState<GeneratedUGCPack | null>(null);

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  const applyProjectDefaults = useCallback((project: ProjectRecord) => {
    setProductName(project.product_name);
    setProductCategory(project.product_category);
    if (project.brand_name) setBrandName(project.brand_name);
    if (project.target_audience) setTargetAudience(project.target_audience);
    if (project.preferred_language) setLanguage(project.preferred_language);
    setReferenceAnalysis(project.reference_analysis ?? null);
    if (project.reference_analysis) {
      setVideoMode('image_to_video');
    }
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function loadInitial() {
      if (!accessToken) return;
      setIsLoadingInitial(true);
      try {
        const [statusRes, projList, profileRes] = await Promise.all([
          fetchStudioStatus(controller.signal).catch(() => null),
          listProjects(accessToken).catch(() => [] as ProjectRecord[]),
          fetchMyProfile(accessToken).catch(() => null),
        ]);

        if (!active) return;

        if (statusRes) {
          setStudioStatus(statusRes);
          setModelPreference(statusRes.default_model || 'gemini-3.5-flash-lite');
        }
        setProjects(projList);

        if (loadedGeneration) {
          setSavedRecord(loadedGeneration);
          setEditableOutput(loadedGeneration.generated_output);
          setTitle(loadedGeneration.title);
          setProductName(loadedGeneration.product_name);
          setProductCategory(loadedGeneration.product_category);
          setOutputMode(loadedGeneration.output_mode);
          setTargetTool(loadedGeneration.target_tool);
          setLanguage(loadedGeneration.language);
          if (loadedGeneration.project_id) {
            setSelectedProjectId(loadedGeneration.project_id);
          }
          const brief = loadedGeneration.input_brief;
          if (typeof brief.brand_name === 'string') setBrandName(brief.brand_name);
          if (typeof brief.target_audience === 'string') setTargetAudience(brief.target_audience);
          if (typeof brief.product_description === 'string') {
            setProductDescription(brief.product_description);
          }
          if (Array.isArray(brief.key_selling_points)) {
            setSellingPointsText(brief.key_selling_points.map(String).join('\n'));
          }
          if (typeof brief.call_to_action_goal === 'string') setCtaGoal(brief.call_to_action_goal);
          if (
            brief.video_generation_mode === 'text_to_video' ||
            brief.video_generation_mode === 'image_to_video'
          ) {
            setVideoMode(brief.video_generation_mode);
          }
          if (typeof brief.ugc_style === 'string') setUgcStyle(brief.ugc_style);
          if (typeof brief.tone === 'string') setTone(brief.tone);
          if (
            brief.aspect_ratio === '9:16' ||
            brief.aspect_ratio === '16:9' ||
            brief.aspect_ratio === '1:1' ||
            brief.aspect_ratio === '4:5'
          ) {
            setAspectRatio(brief.aspect_ratio);
          }
          if (typeof brief.duration_seconds === 'number') {
            const clamped = Math.min(60, Math.max(5, Math.round(brief.duration_seconds)));
            setDurationSeconds(clamped);
            setDurationInput(String(clamped));
          }
          if (brief.reference_analysis && typeof brief.reference_analysis === 'object') {
            setReferenceAnalysis(brief.reference_analysis as ReferenceImageAnalysis);
          }
          return;
        }

        const paramProjectId = searchParams.get('projectId');
        const matched = paramProjectId ? projList.find((p) => p.id === paramProjectId) : undefined;
        if (matched) {
          setSelectedProjectId(matched.id);
          applyProjectDefaults(matched);
        } else if (profileRes) {
          if (profileRes.brand_name) setBrandName(profileRes.brand_name);
          if (profileRes.primary_category) setProductCategory(profileRes.primary_category);
          if (profileRes.preferred_language) setLanguage(profileRes.preferred_language);
        }
      } finally {
        if (active) setIsLoadingInitial(false);
      }
    }

    loadInitial();

    return () => {
      active = false;
      controller.abort();
    };
  }, [accessToken, applyProjectDefaults, loadedGeneration, searchParams]);

  const handleSelectProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    const proj = projects.find((p) => p.id === projectId);
    if (proj) {
      applyProjectDefaults(proj);
    } else {
      setReferenceAnalysis(null);
    }
  };

  const handleCreateInlineProject = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || isCreatingProject) return;
    setProjectError(null);

    if (!newProjTitle.trim() || !newProjProduct.trim()) {
      setProjectError('Enter both a project title and product name.');
      return;
    }

    setIsCreatingProject(true);
    try {
      const created = await createProject(accessToken, {
        title: newProjTitle.trim(),
        product_name: newProjProduct.trim(),
        product_category: newProjCategory,
        brand_name: brandName.trim(),
        target_audience: targetAudience.trim(),
        preferred_language: language,
      });
      setProjects((prev) => [created, ...prev]);
      setSelectedProjectId(created.id);
      applyProjectDefaults(created);
      setNewProjTitle('');
      setNewProjProduct('');
      setShowNewProjectForm(false);
    } catch (err: unknown) {
      setProjectError(err instanceof Error ? err.message : 'Unable to create project.');
    } finally {
      setIsCreatingProject(false);
    }
  };

  const handleProjectUpdated = (updated: ProjectRecord) => {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleGenerate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || isGenerating) return;
    setGenerateError(null);

    if (!productName.trim()) {
      setGenerateError('Please enter a product name.');
      return;
    }
    if (productDescription.trim().length < 10) {
      setGenerateError('Product description must be at least 10 characters.');
      return;
    }
    if (!aiConsent) {
      setGenerateError(
        'Explicit privacy consent is required before sending your brief to Gemini.',
      );
      return;
    }

    const sellingPoints = sellingPointsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);

    const parsedDuration = Number(durationInput);
    const resolvedDuration = Number.isFinite(parsedDuration)
      ? Math.min(60, Math.max(5, Math.round(parsedDuration)))
      : durationSeconds;
    if (resolvedDuration !== durationSeconds) {
      setDurationSeconds(resolvedDuration);
    }
    setDurationInput(String(resolvedDuration));

    setIsGenerating(true);
    try {
      const record = await generateStudioPrompts(accessToken, {
        project_id: selectedProjectId || null,
        title: title.trim() || null,
        product_name: productName.trim(),
        product_category: productCategory,
        brand_name: brandName.trim(),
        product_description: productDescription.trim(),
        target_audience: targetAudience.trim(),
        output_mode: outputMode,
        video_generation_mode: videoMode,
        target_tool: targetTool,
        ugc_style: ugcStyle,
        tone,
        aspect_ratio: aspectRatio,
        duration_seconds: resolvedDuration,
        language,
        include_english_translation: includeEnglishTranslation,
        key_selling_points: sellingPoints,
        call_to_action_goal: ctaGoal.trim(),
        reference_analysis: referenceAnalysis,
        model_preference: modelPreference || null,
        ai_consent_accepted: true,
      });

      setSavedRecord(record);
      setEditableOutput(record.generated_output);
      // Require fresh explicit consent for any subsequent AI request
      setAiConsent(false);
    } catch (err: unknown) {
      setGenerateError(err instanceof Error ? err.message : 'Unable to generate prompts.');
    } finally {
      setIsGenerating(false);
    }
  };

  const aiConfigured = Boolean(studioStatus?.ai_configured);
  const disclosure =
    studioStatus?.privacy_disclosure ??
    'Prompts are sent to the configured AI provider solely to generate text prompts and social copy.';

  return (
    <div className="cb-container cb-workspace">
      <header className="cb-workspace-header">
        <div>
          <span className="cb-eyebrow">
            <Sparkles size={14} />
            AI UGC Prompt Studio · Text Prompts Only
          </span>
          <h1 className="cb-workspace-title">Prompt &amp; Reach Studio</h1>
          <p className="cb-workspace-subtitle">
            Generate structured external AI image/video prompts, multilingual scripts, and
            4-platform social optimization copy.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Link to="/projects" className="cb-btn cb-btn-secondary">
            Manage Projects
          </Link>
          <Link to="/history" className="cb-btn cb-btn-secondary">
            <History size={16} />
            Prompt History
          </Link>
        </div>
      </header>

      {!isLoadingInitial && studioStatus && !studioStatus.ai_configured && (
        <div className="cb-alert cb-alert-warn" role="status" style={{ marginBottom: '20px' }}>
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>Gemini AI key is not configured in backend/.env yet.</strong>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem' }}>
              You can still manage projects and inspect saved history, or add{' '}
              <code>AI_API_KEY</code> to <code>backend/.env</code> to enable live generation and
              reference image analysis.
            </p>
          </div>
        </div>
      )}

      {isLoadingInitial ? (
        <div className="cb-panel-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Loader2 size={18} className="cb-spin" />
            <span>Loading studio configuration and projects…</span>
          </div>
        </div>
      ) : (
        <div className="cb-studio-grid">
          {/* Left Column: Brief & Reference Image */}
          <form className="cb-panel-card" onSubmit={handleGenerate} noValidate>
            {/* Project Picker + Quick Inline Creator */}
            <div className="cb-field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label htmlFor="studio-project-select" className="cb-field-label">
                  Project Workspace (required for reference images)
                </label>
                <button
                  type="button"
                  className="cb-copy-btn"
                  onClick={() => setShowNewProjectForm((prev) => !prev)}
                >
                  <FolderPlus size={13} />
                  <span>{showNewProjectForm ? 'Cancel' : 'New Project'}</span>
                </button>
              </div>
              <select
                id="studio-project-select"
                className="cb-select"
                value={selectedProjectId}
                onChange={(e) => handleSelectProject(e.target.value)}
              >
                <option value="">Standalone brief (no project selected)</option>
                {projects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.title} · {proj.product_name}
                  </option>
                ))}
              </select>
            </div>

            {showNewProjectForm && (
              <div className="cb-inline-project-box">
                <strong style={{ fontSize: '0.86rem' }}>Create New Project</strong>
                {projectError && (
                  <div className="cb-alert cb-alert-error" role="alert">
                    <AlertCircle size={16} />
                    <span>{projectError}</span>
                  </div>
                )}
                <div className="cb-form-grid-2">
                  <div className="cb-field">
                    <label htmlFor="inline-proj-title" className="cb-field-label">
                      Project title
                    </label>
                    <input
                      id="inline-proj-title"
                      type="text"
                      className="cb-input"
                      placeholder="Q4 Glow Launch"
                      value={newProjTitle}
                      onChange={(e) => setNewProjTitle(e.target.value)}
                    />
                  </div>
                  <div className="cb-field">
                    <label htmlFor="inline-proj-product" className="cb-field-label">
                      Product name
                    </label>
                    <input
                      id="inline-proj-product"
                      type="text"
                      className="cb-input"
                      placeholder="Hydra Glow Serum"
                      value={newProjProduct}
                      onChange={(e) => setNewProjProduct(e.target.value)}
                    />
                  </div>
                </div>
                <div className="cb-field">
                  <label htmlFor="inline-proj-category" className="cb-field-label">
                    Category
                  </label>
                  <select
                    id="inline-proj-category"
                    className="cb-select"
                    value={newProjCategory}
                    onChange={(e) => setNewProjCategory(e.target.value)}
                  >
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  className="cb-btn cb-btn-secondary"
                  onClick={handleCreateInlineProject}
                  disabled={isCreatingProject}
                >
                  {isCreatingProject ? (
                    <>
                      <Loader2 size={15} className="cb-spin" />
                      Creating…
                    </>
                  ) : (
                    'Create & Select Project'
                  )}
                </button>
              </div>
            )}

            <div className="cb-form-grid-2">
              <div className="cb-field">
                <label htmlFor="studio-product-name" className="cb-field-label">
                  Product name *
                </label>
                <input
                  id="studio-product-name"
                  type="text"
                  className="cb-input"
                  placeholder="Lumen Cordless Desk Lamp"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  required
                />
              </div>

              <div className="cb-field">
                <label htmlFor="studio-category" className="cb-field-label">
                  Product category *
                </label>
                <select
                  id="studio-category"
                  className="cb-select"
                  value={productCategory}
                  onChange={(e) => setProductCategory(e.target.value)}
                >
                  {PRODUCT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="cb-form-grid-2">
              <div className="cb-field">
                <label htmlFor="studio-brand" className="cb-field-label">
                  Brand name
                </label>
                <input
                  id="studio-brand"
                  type="text"
                  className="cb-input"
                  placeholder="Optional"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                />
              </div>

              <div className="cb-field">
                <label htmlFor="studio-title" className="cb-field-label">
                  Brief / History title
                </label>
                <input
                  id="studio-title"
                  type="text"
                  className="cb-input"
                  placeholder="Auto-generated if left blank"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
            </div>

            <div className="cb-field">
              <label htmlFor="studio-audience" className="cb-field-label">
                Target audience
              </label>
              <input
                id="studio-audience"
                type="text"
                className="cb-input"
                placeholder="e.g., Remote creatives and home-office buyers"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
              />
            </div>

            <div className="cb-field">
              <label htmlFor="studio-description" className="cb-field-label">
                Detailed creative brief &amp; product description *
              </label>
              <textarea
                id="studio-description"
                className="cb-textarea"
                rows={3}
                placeholder="Describe what the product does, how it looks, key benefits, and the UGC moment you want external AI tools to depict…"
                value={productDescription}
                onChange={(e) => setProductDescription(e.target.value)}
                required
              />
            </div>

            <div className="cb-form-grid-2">
              <div className="cb-field">
                <label htmlFor="studio-selling-points" className="cb-field-label">
                  Key selling points (one per line, max 6)
                </label>
                <textarea
                  id="studio-selling-points"
                  className="cb-textarea"
                  rows={3}
                  placeholder={'Glare-free warm dimming\n14-hour USB-C battery'}
                  value={sellingPointsText}
                  onChange={(e) => setSellingPointsText(e.target.value)}
                />
              </div>

              <div className="cb-field">
                <label htmlFor="studio-cta-goal" className="cb-field-label">
                  Call-to-action goal
                </label>
                <textarea
                  id="studio-cta-goal"
                  className="cb-textarea"
                  rows={3}
                  placeholder="e.g., Save post & check bio link for launch bundle"
                  value={ctaGoal}
                  onChange={(e) => setCtaGoal(e.target.value)}
                />
              </div>
            </div>

            <div className="cb-form-grid-2">
              <div className="cb-field">
                <label htmlFor="studio-output-mode" className="cb-field-label">
                  Output mode
                </label>
                <select
                  id="studio-output-mode"
                  className="cb-select"
                  value={outputMode}
                  onChange={(e) => setOutputMode(e.target.value as OutputMode)}
                >
                  {OUTPUT_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cb-field">
                <label htmlFor="studio-video-mode" className="cb-field-label">
                  Video prompt mode
                </label>
                <select
                  id="studio-video-mode"
                  className="cb-select"
                  value={videoMode}
                  onChange={(e) => setVideoMode(e.target.value as VideoGenerationMode)}
                >
                  {VIDEO_GENERATION_MODES.map((vm) => (
                    <option key={vm.value} value={vm.value}>
                      {vm.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="cb-form-grid-3">
              <div className="cb-field">
                <label htmlFor="studio-tool" className="cb-field-label">
                  Target AI tool
                </label>
                <select
                  id="studio-tool"
                  className="cb-select"
                  value={targetTool}
                  onChange={(e) => setTargetTool(e.target.value)}
                >
                  {TARGET_TOOLS.map((tool) => (
                    <option key={tool} value={tool}>
                      {tool}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cb-field">
                <label htmlFor="studio-aspect" className="cb-field-label">
                  Aspect ratio
                </label>
                <select
                  id="studio-aspect"
                  className="cb-select"
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                >
                  {ASPECT_RATIOS.map((ar) => (
                    <option key={ar} value={ar}>
                      {ar}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cb-field">
                <label htmlFor="studio-duration" className="cb-field-label">
                  Duration (5–60s)
                </label>
                <input
                  id="studio-duration"
                  type="number"
                  min={5}
                  max={60}
                  className="cb-input"
                  value={durationInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setDurationInput(raw);
                    const parsed = Number(raw);
                    if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 5 && parsed <= 60) {
                      setDurationSeconds(Math.round(parsed));
                    }
                  }}
                  onBlur={() => {
                    const parsed = Number(durationInput);
                    const clamped =
                      durationInput.trim() !== '' && Number.isFinite(parsed)
                        ? Math.min(60, Math.max(5, Math.round(parsed)))
                        : durationSeconds;
                    setDurationSeconds(clamped);
                    setDurationInput(String(clamped));
                  }}
                />
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                  {[15, 30, 45, 60].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`cb-tab-btn ${durationSeconds === preset ? 'cb-tab-btn-active' : ''}`}
                      style={{ padding: '4px 9px', fontSize: '0.75rem' }}
                      onClick={() => {
                        setDurationSeconds(preset);
                        setDurationInput(String(preset));
                      }}
                    >
                      {preset}s
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="cb-form-grid-3">
              <div className="cb-field">
                <label htmlFor="studio-style" className="cb-field-label">
                  Visual / UGC style
                </label>
                <select
                  id="studio-style"
                  className="cb-select"
                  value={ugcStyle}
                  onChange={(e) => setUgcStyle(e.target.value)}
                >
                  {UGC_STYLES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cb-field">
                <label htmlFor="studio-tone" className="cb-field-label">
                  Creator tone
                </label>
                <select
                  id="studio-tone"
                  className="cb-select"
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                >
                  {CREATOR_TONES.map((tn) => (
                    <option key={tn.value} value={tn.value}>
                      {tn.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cb-field">
                <label htmlFor="studio-language" className="cb-field-label">
                  Dialogue language
                </label>
                <select
                  id="studio-language"
                  className="cb-select"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                >
                  {LANGUAGE_OPTIONS.map((lang) => (
                    <option key={lang.value} value={lang.value}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="cb-form-grid-2" style={{ alignItems: 'end' }}>
              <div className="cb-field">
                <label htmlFor="studio-model" className="cb-field-label">
                  Gemini model
                </label>
                <select
                  id="studio-model"
                  className="cb-select"
                  value={modelPreference}
                  onChange={(e) => setModelPreference(e.target.value)}
                >
                  {(studioStatus?.available_models.length
                    ? studioStatus.available_models
                    : ['gemini-3.5-flash-lite', 'gemini-3.8-flash']
                  ).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  paddingBottom: '10px',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={includeEnglishTranslation}
                  onChange={(e) => setIncludeEnglishTranslation(e.target.checked)}
                  style={{ accentColor: 'var(--cb-pink-500)' }}
                />
                <span>Include English translation for non-English dialogue</span>
              </label>
            </div>

            {accessToken && (
              <ReferenceImageUploader
                accessToken={accessToken}
                selectedProject={selectedProject}
                studioStatus={studioStatus}
                modelPreference={modelPreference}
                analysis={referenceAnalysis}
                onAnalysisChange={setReferenceAnalysis}
                onProjectUpdated={handleProjectUpdated}
              />
            )}

            <AiConsentBox
              id="cb-generate-consent"
              disclosure={disclosure}
              checked={aiConsent}
              onChange={setAiConsent}
              disabled={isGenerating}
              label="I consent to sending this brief to Gemini for this text prompt generation request."
            />

            {generateError && (
              <div className="cb-alert cb-alert-error" role="alert">
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>{generateError}</span>
              </div>
            )}

            <button
              type="submit"
              className="cb-btn cb-btn-primary"
              disabled={isGenerating || !aiConsent || !aiConfigured}
            >
              {isGenerating ? (
                <>
                  <Loader2 size={17} className="cb-spin" />
                  Generating Text Prompts &amp; Reach Copy…
                </>
              ) : (
                <>
                  <Sparkles size={17} />
                  Generate Text Prompts &amp; Copy
                </>
              )}
            </button>
          </form>

          {/* Right Column: Generated Output */}
          <section aria-label="Generated Prompt Output">
            {isGenerating ? (
              <div className="cb-empty-panel">
                <Loader2 size={28} className="cb-spin" style={{ color: 'var(--cb-pink-500)' }} />
                <h2 style={{ margin: 0, fontFamily: 'var(--cb-font-display)', fontSize: '1.6rem' }}>
                  Crafting your prompt studio package…
                </h2>
                <p style={{ margin: 0, color: 'var(--cb-text-secondary)', maxWidth: '400px' }}>
                  Synthesizing external AI prompts, dialogue script, and 4-platform Caption &amp;
                  Reach Optimizer copy.
                </p>
              </div>
            ) : editableOutput ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {savedRecord && (
                  <div className="cb-alert cb-alert-success" role="status">
                    <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span>
                      Saved to Prompt History as <strong>{savedRecord.title}</strong>. You can
                      edit any text below before copying.
                    </span>
                  </div>
                )}
                <PromptOutputViewer
                  output={editableOutput}
                  providerName={savedRecord?.provider_name}
                  modelName={savedRecord?.model_name}
                  tokenUsage={savedRecord?.token_usage}
                  onChange={setEditableOutput}
                />
              </div>
            ) : (
              <div className="cb-empty-panel">
                <Sparkles size={26} style={{ color: 'var(--cb-pink-500)' }} />
                <h2 style={{ margin: 0, fontFamily: 'var(--cb-font-display)', fontSize: '1.65rem' }}>
                  Your structured prompts will appear here
                </h2>
                <p style={{ margin: 0, color: 'var(--cb-text-secondary)', maxWidth: '420px', fontSize: '0.92rem' }}>
                  Complete the brief, optionally analyze a reference image on a project, confirm
                  privacy consent, and generate real text prompts for external AI image and video
                  tools.
                </p>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
