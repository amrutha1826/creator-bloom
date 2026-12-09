import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PromptOutputViewer } from '../components/studio/PromptOutputViewer';
import { ReferenceImageUploader } from '../components/studio/ReferenceImageUploader';
import { HistoryPage } from '../pages/HistoryPage';
import { ProjectsPage } from '../pages/ProjectsPage';
import { StudioPage } from '../pages/StudioPage';
import * as profileService from '../services/profileService';
import * as projectsService from '../services/projectsService';
import * as promptsService from '../services/promptsService';
import * as studioService from '../services/studioService';
import { PromptGenerationRecord, StudioStatusResponse } from '../services/studioService';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: '11111111-1111-1111-1111-111111111111',
      email: 'creator@example.com',
      full_name: 'Maya Lin',
      avatar_url: null,
    },
    accessToken: 'test-jwt-token',
    authStatus: {
      supabase_configured: true,
      google_oauth_enabled: true,
      setup_hint: null,
    },
    isInitializing: false,
    isAuthenticating: false,
    login: vi.fn(),
    signup: vi.fn(),
    logout: vi.fn(),
    requestPasswordReset: vi.fn(),
    updatePassword: vi.fn(),
    startGoogleOAuth: vi.fn(),
    syncExternalSession: vi.fn(),
  }),
}));

const MOCK_STATUS: StudioStatusResponse = {
  ai_configured: true,
  ai_provider: 'gemini',
  default_model: 'gemini-3.5-flash-lite',
  available_models: ['gemini-3.5-flash-lite', 'gemini-3.8-flash'],
  vision_supported: true,
  storage_configured: true,
  rate_limit_per_minute: 10,
  requires_explicit_consent: true,
  privacy_disclosure: 'Test disclosure: prompts and images are sent to Gemini Free Tier only with consent.',
};

const MOCK_PROJECT: projectsService.ProjectRecord = {
  id: 'proj-1',
  user_id: '11111111-1111-1111-1111-111111111111',
  title: 'Glow Launch',
  product_name: 'Hydra Serum (30ml)',
  product_category: 'Skincare & Beauty',
  brand_name: 'Petal Lab',
  target_audience: 'Skincare enthusiasts',
  preferred_language: 'en',
  reference_image_path: null,
  reference_analysis: null,
  created_at: '2026-12-08T12:00:00Z',
  updated_at: '2026-12-08T12:00:00Z',
};

function makePlatformPack(platform: 'instagram_reels' | 'youtube_shorts' | 'tiktok' | 'facebook_reels') {
  return {
    platform,
    hooks: ['Watch how texture melts in 2 seconds', 'Why this dropper replaced three steps'],
    caption_variations: [
      {
        style_label: 'Storytelling',
        caption_text: 'Tested this frosted glass serum across dry winter mornings.',
        cta_line: 'Save for your morning routine.',
      },
      {
        style_label: 'Direct Benefit',
        caption_text: 'Lightweight hydration with zero sticky residue.',
        cta_line: 'Comment GLOW for details.',
      },
    ],
    seo_keywords: ['hydrating serum', 'skincare routine', 'dewy skin'],
    hashtags: ['#skincareugc', '#hydratingserum', '#ugcstudio'],
    ctas: ['Save for later', 'Comment GLOW'],
    pinned_comments: ['Drop your skin type below!'],
    cover_titles: ['3-Second Glow Test', 'Morning Serum Routine'],
    reach_optimization_notes: [
      'Show product texture within first 2 seconds.',
      'Keep captions clear of lower-right UI buttons.',
    ],
  };
}

const MOCK_GENERATION: PromptGenerationRecord = {
  id: 'gen-1',
  user_id: '11111111-1111-1111-1111-111111111111',
  project_id: 'proj-1',
  title: 'Hydra Serum (30ml) Bundle',
  product_name: 'Hydra Serum (30ml)',
  product_category: 'Skincare & Beauty',
  output_mode: 'full_ugc_bundle',
  target_tool: 'Sora',
  language: 'en',
  input_brief: {
    brand_name: 'Petal Lab',
    product_description: 'Lightweight hyaluronic and peptide serum in frosted glass bottle.',
  },
  generated_output: {
    text_only_notice: 'Text prompts and social copy only. No media files generated.',
    video_generation_mode: 'text_to_video',
    target_tool: 'Sora',
    image_prompts: [
      {
        scene_label: 'Morning Vanity Hero',
        prompt_text: 'Soft warm sunlight on beige linen vanity with frosted glass serum dropper bottle.',
        negative_prompt_text: 'harsh flash, distorted label',
        camera_and_lighting_notes: '50mm natural window light',
        aspect_ratio: '9:16',
      },
    ],
    video_prompts: [
      {
        scene_number: 1,
        duration_hint: '0s-4s',
        shot_type: 'Handheld close-up',
        visual_prompt_text: 'Creator holds frosted glass serum bottle near sunlit bathroom mirror, gentle push-in.',
        camera_movement: 'Slow handheld dolly-in',
        subject_action_and_product_interaction: 'Applies one drop onto back of hand.',
        motion_and_continuity_notes: 'Maintain warm beige palette.',
      },
    ],
    dialogue_script: {
      language: 'en',
      hook_line: 'If your skin feels tight by noon, watch this drop test.',
      body_lines: ['One layer of Hydra Serum absorbs cleanly without heaviness.'],
      cta_line: 'Save this routine for your next restock.',
      on_screen_text_cues: ['0-3s: Zero sticky feel'],
      delivery_and_pacing_notes: 'Warm, relaxed pacing.',
      english_reference_translation: null,
    },
    caption_reach_optimizer: {
      instagram_reels: makePlatformPack('instagram_reels'),
      youtube_shorts: makePlatformPack('youtube_shorts'),
      tiktok: makePlatformPack('tiktok'),
      facebook_reels: makePlatformPack('facebook_reels'),
      disclaimer: 'Optimization notes reflect structural best practices only; no live trend or virality guarantees.',
    },
  },
  provider_name: 'gemini',
  model_name: 'gemini-3.8-flash',
  token_usage: { total_tokens: 940 },
  is_favorite: false,
  created_at: '2026-12-08T12:05:00Z',
  updated_at: '2026-12-08T12:05:00Z',
};

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('Phase 3 Step 4 Frontend Workflows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires project selection, validates file type/size, enforces consent, and resets consent on ReferenceImageUploader', async () => {
    const user = userEvent.setup();
    const onAnalysisChange = vi.fn();
    const onProjectUpdated = vi.fn();

    // 1. Without a project selected, upload is blocked with instruction
    const { rerender } = renderWithRouter(
      <ReferenceImageUploader
        accessToken="test-jwt-token"
        selectedProject={null}
        studioStatus={MOCK_STATUS}
        modelPreference="gemini-3.8-flash"
        analysis={null}
        onAnalysisChange={onAnalysisChange}
        onProjectUpdated={onProjectUpdated}
      />,
    );
    expect(
      screen.getByText(/Create or select a project above before uploading a reference image/i),
    ).toBeInTheDocument();

    // 2. With a project selected, validate MIME/size and explicit consent
    const analyzeSpy = vi.spyOn(studioService, 'analyzeReferenceImage').mockResolvedValue({
      storage_path: '11111111-1111-1111-1111-111111111111/test.jpg',
      signed_url: 'https://example.supabase.co/signed/test.jpg',
      signed_url_expires_in: 300,
      analysis: {
        product_type: 'Frosted Serum Bottle',
        visual_summary: 'Blush-pink frosted dropper bottle.',
        dominant_colors: ['blush pink', 'beige'],
        materials_and_finish: ['frosted glass'],
        packaging_or_text_cues: ['minimal serif label'],
        suggested_settings_and_lighting: ['morning window light'],
        ugc_staging_ideas: ['hand holding dropper'],
      },
      provider_name: 'gemini',
      model_name: 'gemini-3.8-flash',
      token_usage: {
        input_tokens: 100,
        output_tokens: 120,
        thought_tokens: 0,
        cached_tokens: 0,
        total_tokens: 220,
      },
      project_updated: true,
    });

    rerender(
      <MemoryRouter>
        <ReferenceImageUploader
          accessToken="test-jwt-token"
          selectedProject={MOCK_PROJECT}
          studioStatus={MOCK_STATUS}
          modelPreference="gemini-3.8-flash"
          analysis={null}
          onAnalysisChange={onAnalysisChange}
          onProjectUpdated={onProjectUpdated}
        />
      </MemoryRouter>,
    );

    const fileInput = document.querySelector('#cb-ref-image-input') as HTMLInputElement;

    // Reject SVG
    const badFile = new File(['<svg></svg>'], 'icon.svg', { type: 'image/svg+xml' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(screen.getByRole('alert')).toHaveTextContent(/Unsupported file format/i);

    // Reject > 5MB
    const bigFile = new File([new Uint8Array(5 * 1024 * 1024 + 10)], 'huge.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(fileInput, { target: { files: [bigFile] } });
    expect(screen.getByRole('alert')).toHaveTextContent(/5 MB or smaller/i);

    // Valid JPEG -> consent required before Upload & Analyze button enables
    const goodFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'serum.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(fileInput, { target: { files: [goodFile] } });

    const analyzeBtn = screen.getByRole('button', { name: /Upload & Analyze Image/i });
    expect(analyzeBtn).toBeDisabled();
    expect(analyzeSpy).not.toHaveBeenCalled();

    const consentCheckbox = screen.getByLabelText(/I consent to uploading this reference image/i);
    await user.click(consentCheckbox);
    expect(analyzeBtn).toBeEnabled();

    await user.click(analyzeBtn);

    await waitFor(() => {
      expect(analyzeSpy).toHaveBeenCalledTimes(1);
    });
    expect(onAnalysisChange).toHaveBeenCalledWith(
      expect.objectContaining({ product_type: 'Frosted Serum Bottle' }),
    );
    expect(onProjectUpdated).toHaveBeenCalled();
  });

  it('generates prompts on StudioPage only with explicit consent, renders 4-platform output, and resets consent', async () => {
    const user = userEvent.setup();
    vi.spyOn(studioService, 'fetchStudioStatus').mockResolvedValue(MOCK_STATUS);
    vi.spyOn(projectsService, 'listProjects').mockResolvedValue([MOCK_PROJECT]);
    vi.spyOn(profileService, 'fetchMyProfile').mockResolvedValue({
      id: MOCK_PROJECT.user_id,
      email: 'creator@example.com',
      full_name: 'Maya Lin',
      brand_name: 'Petal Lab',
      primary_category: 'Skincare & Beauty',
      preferred_language: 'en',
      bio: '',
      avatar_url: null,
      role: 'user',
      created_at: null,
      updated_at: null,
    });
    const genSpy = vi
      .spyOn(studioService, 'generateStudioPrompts')
      .mockResolvedValue(MOCK_GENERATION);

    renderWithRouter(<StudioPage />);

    await waitFor(() => {
      expect(screen.getByLabelText(/Product name/i)).toBeInTheDocument();
    });

    const modelSelect = screen.getByLabelText(/Gemini model/i) as HTMLSelectElement;
    expect(modelSelect.value).toBe('gemini-3.5-flash-lite');
    expect(screen.getByRole('option', { name: 'gemini-3.5-flash-lite' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'gemini-3.8-flash' })).toBeInTheDocument();

    // Switching manually to gemini-3.8-flash remains supported
    await user.selectOptions(modelSelect, 'gemini-3.8-flash');
    expect(modelSelect.value).toBe('gemini-3.8-flash');
    await user.selectOptions(modelSelect, 'gemini-3.5-flash-lite');
    expect(modelSelect.value).toBe('gemini-3.5-flash-lite');

    await user.type(screen.getByLabelText(/Product name/i), 'Hydra Serum (30ml)');
    await user.type(
      screen.getByLabelText(/Detailed creative brief/i),
      'Lightweight hyaluronic peptide serum in frosted glass bottle.',
    );

    const submitBtn = screen.getByRole('button', { name: /Generate Text Prompts & Copy/i });
    expect(submitBtn).toBeDisabled();

    const consentBox = screen.getByLabelText(/I consent to sending this brief to Gemini/i);
    await user.click(consentBox);
    expect(submitBtn).toBeEnabled();

    await user.click(submitBtn);

    await waitFor(() => {
      expect(genSpy).toHaveBeenCalledTimes(1);
    });

    // Structured output rendered and consent reset to false
    expect(screen.getByText(/Saved to Prompt History as/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy Complete Output/i })).toBeInTheDocument();
    expect(consentBox).not.toBeChecked();

    // Switch to Caption & Reach Optimizer tab and inspect platforms
    await user.click(screen.getByRole('tab', { name: /Caption & Reach Optimizer/i }));
    expect(screen.getByRole('button', { name: 'Instagram Reels' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'YouTube Shorts' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'TikTok' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Facebook Reels' })).toBeInTheDocument();
  });

  it('lists, creates, loads signed private images, and deletes projects on ProjectsPage', async () => {
    const user = userEvent.setup();
    const projectWithImage = {
      ...MOCK_PROJECT,
      reference_image_path: '11111111-1111-1111-1111-111111111111/lamp.jpg',
    };

    vi.spyOn(projectsService, 'listProjects').mockResolvedValue([projectWithImage]);
    const signedSpy = vi
      .spyOn(projectsService, 'getProjectReferenceImageUrl')
      .mockResolvedValue({
        storage_path: projectWithImage.reference_image_path,
        signed_url: 'https://example.supabase.co/signed/lamp.jpg',
        expires_in: 300,
      });
    const createSpy = vi.spyOn(projectsService, 'createProject').mockResolvedValue({
      ...MOCK_PROJECT,
      id: 'proj-2',
      title: 'Tech Desk Launch',
      product_name: 'Lumen Lamp',
      product_category: 'Consumer Tech',
    });
    const deleteSpy = vi
      .spyOn(projectsService, 'deleteProject')
      .mockResolvedValue({ message: 'Deleted' });

    renderWithRouter(<ProjectsPage />);

    await waitFor(() => {
      expect(signedSpy).toHaveBeenCalledWith('test-jwt-token', 'proj-1');
    });
    expect(screen.getByAltText(/Hydra Serum \(30ml\) reference/i)).toHaveAttribute(
      'src',
      'https://example.supabase.co/signed/lamp.jpg',
    );

    await user.click(screen.getByRole('button', { name: /New Project/i }));
    await user.type(screen.getByLabelText(/Project title \*/i), 'Tech Desk Launch');
    await user.type(screen.getByLabelText(/Product name \*/i), 'Lumen Lamp');
    await user.click(screen.getByRole('button', { name: /^Create Project$/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalled();
    });

    await user.click(screen.getByRole('button', { name: /^Delete$/i }));
    await user.click(screen.getByRole('button', { name: /Confirm Delete/i }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('test-jwt-token', 'proj-2');
    });
  });

  it('fetches, searches, toggles favorites, and deletes records on HistoryPage', async () => {
    const user = userEvent.setup();
    vi.spyOn(projectsService, 'listProjects').mockResolvedValue([MOCK_PROJECT]);
    const listPromptsSpy = vi
      .spyOn(promptsService, 'listPromptGenerations')
      .mockResolvedValue([MOCK_GENERATION]);
    const updateSpy = vi
      .spyOn(promptsService, 'updatePromptGeneration')
      .mockResolvedValue({ ...MOCK_GENERATION, is_favorite: true });
    const deleteSpy = vi
      .spyOn(promptsService, 'deletePromptGeneration')
      .mockResolvedValue({ message: 'Deleted' });

    renderWithRouter(<HistoryPage />);

    await waitFor(() => {
      expect(listPromptsSpy).toHaveBeenCalled();
    });

    await user.type(screen.getByLabelText(/Search title or product/i), 'Serum (30ml)');
    await waitFor(() => {
      expect(listPromptsSpy).toHaveBeenCalledWith(
        'test-jwt-token',
        expect.objectContaining({ search: 'Serum (30ml)' }),
        expect.any(AbortSignal),
      );
    });

    await user.click(screen.getByRole('button', { name: /Mark as favorite/i }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('test-jwt-token', 'gen-1', { is_favorite: true });
    });

    await user.click(screen.getByRole('button', { name: /^Delete$/i }));
    await user.click(screen.getByRole('button', { name: /Confirm Delete/i }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('test-jwt-token', 'gen-1');
    });
  });

  it('automatically switches PromptOutputViewer activeTab when output sections change', async () => {
    const videoOnly = {
      ...MOCK_GENERATION.generated_output,
      image_prompts: [],
    };
    const imageOnly = {
      ...MOCK_GENERATION.generated_output,
      video_prompts: [],
      dialogue_script: null,
    };
    const captionOnly = {
      ...MOCK_GENERATION.generated_output,
      video_prompts: [],
      image_prompts: [],
      dialogue_script: null,
    };

    const { rerender } = renderWithRouter(<PromptOutputViewer output={videoOnly} readOnly />);
    expect(screen.getByText(/Scene 1 · Handheld close-up/i)).toBeInTheDocument();

    // Switching to an image-only bundle must switch activeTab away from empty 'video'
    rerender(
      <MemoryRouter>
        <PromptOutputViewer output={imageOnly} readOnly />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(/Morning Vanity Hero/i)).toBeInTheDocument();
    });

    // Switching to a caption-only bundle must switch activeTab to 'optimizer'
    rerender(
      <MemoryRouter>
        <PromptOutputViewer output={captionOnly} readOnly />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(/Instagram Reels Copy Pack/i)).toBeInTheDocument();
    });
  });

  it('preserves upload confirmation banner when parent updates project reference_image_path', async () => {
    const user = userEvent.setup();
    const signedUrlSpy = vi
      .spyOn(projectsService, 'getProjectReferenceImageUrl')
      .mockResolvedValue({
        storage_path: '11111111-1111-1111-1111-111111111111/new.jpg',
        signed_url: 'https://example.supabase.co/signed/new.jpg',
        expires_in: 300,
      });

    vi.spyOn(studioService, 'analyzeReferenceImage').mockResolvedValue({
      storage_path: '11111111-1111-1111-1111-111111111111/new.jpg',
      signed_url: 'https://example.supabase.co/signed/new.jpg',
      signed_url_expires_in: 300,
      analysis: {
        product_type: 'Dropper Bottle',
        visual_summary: 'Frosted pink glass dropper bottle.',
        dominant_colors: ['pink'],
        materials_and_finish: ['frosted glass'],
        packaging_or_text_cues: [],
        suggested_settings_and_lighting: ['morning sunlight'],
        ugc_staging_ideas: ['hand pouring drop'],
      },
      provider_name: 'gemini',
      model_name: 'gemini-3.5-flash-lite',
      token_usage: {
        input_tokens: 120,
        output_tokens: 80,
        thought_tokens: 0,
        cached_tokens: 0,
        total_tokens: 200,
      },
      project_updated: true,
    });

    const StatefulUploaderWrapper: React.FC = () => {
      const [proj, setProj] = React.useState<projectsService.ProjectRecord>(MOCK_PROJECT);
      const [analysis, setAnalysis] = React.useState<studioService.ReferenceImageAnalysis | null>(
        null,
      );
      return (
        <ReferenceImageUploader
          accessToken="test-jwt-token"
          selectedProject={proj}
          studioStatus={MOCK_STATUS}
          modelPreference="gemini-3.5-flash-lite"
          analysis={analysis}
          onAnalysisChange={setAnalysis}
          onProjectUpdated={setProj}
        />
      );
    };

    renderWithRouter(<StatefulUploaderWrapper />);

    const fileInput = document.querySelector('#cb-ref-image-input') as HTMLInputElement;
    const goodFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'serum.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(fileInput, { target: { files: [goodFile] } });
    await user.click(screen.getByLabelText(/I consent to uploading this reference image/i));
    await user.click(screen.getByRole('button', { name: /Upload & Analyze Image/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Image uploaded privately and analyzed with gemini-3\.5-flash-lite/i),
      ).toBeInTheDocument();
    });
    expect(signedUrlSpy).not.toHaveBeenCalled();
  });

  it('prevents duplicate prompt submissions while generation is pending and surfaces API errors', async () => {
    const user = userEvent.setup();
    vi.spyOn(studioService, 'fetchStudioStatus').mockResolvedValue(MOCK_STATUS);
    vi.spyOn(projectsService, 'listProjects').mockResolvedValue([MOCK_PROJECT]);
    vi.spyOn(profileService, 'fetchMyProfile').mockResolvedValue({
      id: MOCK_PROJECT.user_id,
      email: 'creator@example.com',
      full_name: 'Maya Lin',
      brand_name: 'Petal Lab',
      primary_category: 'Skincare & Beauty',
      preferred_language: 'en',
      bio: '',
      avatar_url: null,
      role: 'user',
      created_at: null,
      updated_at: null,
    });

    let rejectPending!: (err: Error) => void;
    const genSpy = vi.spyOn(studioService, 'generateStudioPrompts').mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectPending = reject;
        }),
    );

    renderWithRouter(<StudioPage />);
    await waitFor(() => {
      expect(screen.getByLabelText(/Product name/i)).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/Product name/i), 'Hydra Serum (30ml)');
    await user.type(
      screen.getByLabelText(/Detailed creative brief/i),
      'Lightweight hyaluronic peptide serum in frosted glass bottle.',
    );
    await user.click(screen.getByLabelText(/I consent to sending this brief to Gemini/i));

    const submitBtn = screen.getByRole('button', { name: /Generate Text Prompts & Copy/i });
    const form = submitBtn.closest('form') as HTMLFormElement;
    await user.click(submitBtn);
    fireEvent.submit(form);

    expect(genSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Generating Text Prompts/i })).toBeDisabled();

    rejectPending(new Error('Gemini model temporarily unavailable (503)'));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Gemini model temporarily unavailable \(503\)/i,
      );
    });
  });

  it('submits selected 60s duration cleanly via preset or typing without snapping back to 15s', async () => {
    const user = userEvent.setup();
    vi.spyOn(studioService, 'fetchStudioStatus').mockResolvedValue(MOCK_STATUS);
    vi.spyOn(projectsService, 'listProjects').mockResolvedValue([MOCK_PROJECT]);
    vi.spyOn(profileService, 'fetchMyProfile').mockResolvedValue({
      id: MOCK_PROJECT.user_id,
      email: 'creator@example.com',
      full_name: 'Maya Lin',
      brand_name: 'Petal Lab',
      primary_category: 'Skincare & Beauty',
      preferred_language: 'en',
      bio: '',
      avatar_url: null,
      role: 'user',
      created_at: null,
      updated_at: null,
    });

    const sixtySecScenes = [
      [1, 0, 8],
      [2, 8, 16],
      [3, 16, 24],
      [4, 24, 32],
      [5, 32, 40],
      [6, 40, 48],
      [7, 48, 56],
      [8, 56, 60],
    ].map(([num, s, e]) => ({
      scene_number: num,
      duration_hint: `${s}s-${e}s`,
      shot_type: 'Medium shot',
      visual_prompt_text: `Scene ${num} spanning ${s}s-${e}s with natural lighting and smooth transitions.`,
      camera_movement: 'Smooth dolly',
      subject_action_and_product_interaction: 'Creator demonstrates dropper serum.',
      motion_and_continuity_notes: 'Keep bottle and lighting identical.',
    }));

    const genSpy = vi.spyOn(studioService, 'generateStudioPrompts').mockResolvedValue({
      ...MOCK_GENERATION,
      input_brief: { ...MOCK_GENERATION.input_brief, duration_seconds: 60 },
      generated_output: {
        ...MOCK_GENERATION.generated_output,
        video_prompts: sixtySecScenes,
      },
    });

    renderWithRouter(<StudioPage />);
    await waitFor(() => {
      expect(screen.getByLabelText(/Duration \(5–60s\)/i)).toBeInTheDocument();
    });

    const durationInput = screen.getByLabelText(/Duration \(5–60s\)/i) as HTMLInputElement;
    // Typing 45 after clearing should NOT revert to 15
    await user.clear(durationInput);
    expect(durationInput.value).toBe('');
    await user.type(durationInput, '45');
    expect(durationInput.value).toBe('45');

    // Selecting 60s preset sets 60 cleanly
    await user.click(screen.getByRole('button', { name: '60s' }));
    expect(durationInput.value).toBe('60');

    await user.type(screen.getByLabelText(/Product name/i), 'Hydra Serum (30ml)');
    await user.type(
      screen.getByLabelText(/Detailed creative brief/i),
      'Lightweight hyaluronic peptide serum in frosted glass bottle.',
    );
    await user.click(screen.getByLabelText(/I consent to sending this brief to Gemini/i));
    await user.click(screen.getByRole('button', { name: /Generate Text Prompts & Copy/i }));

    await waitFor(() => {
      expect(genSpy).toHaveBeenCalledWith(
        'test-jwt-token',
        expect.objectContaining({ duration_seconds: 60 }),
      );
    });
    expect(screen.getByText(/8 scenes · ends 60s/i)).toBeInTheDocument();
  });
});
