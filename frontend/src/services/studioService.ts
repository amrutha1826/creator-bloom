import { apiRequest, uploadFormDataWithProgress } from './apiClient';

export type OutputMode = 'video_prompt' | 'image_prompt' | 'caption_pack' | 'full_ugc_bundle';
export type VideoGenerationMode = 'text_to_video' | 'image_to_video';
export type AspectRatio = '9:16' | '16:9' | '1:1' | '4:5';
export type PlatformKey = 'instagram_reels' | 'youtube_shorts' | 'tiktok' | 'facebook_reels';

export interface ReferenceImageAnalysis {
  product_type: string;
  visual_summary: string;
  dominant_colors: string[];
  materials_and_finish: string[];
  packaging_or_text_cues: string[];
  suggested_settings_and_lighting: string[];
  ugc_staging_ideas: string[];
}

export interface StudioStatusResponse {
  ai_configured: boolean;
  ai_provider: string;
  default_model: string;
  available_models: string[];
  vision_supported: boolean;
  storage_configured: boolean;
  rate_limit_per_minute: number;
  requires_explicit_consent: boolean;
  privacy_disclosure: string;
}

export interface ImageAnalysisResponse {
  storage_path: string;
  signed_url: string;
  signed_url_expires_in: number;
  analysis: ReferenceImageAnalysis;
  provider_name: string;
  model_name: string;
  token_usage: {
    input_tokens: number;
    output_tokens: number;
    thought_tokens: number;
    cached_tokens: number;
    total_tokens: number;
  };
  project_updated: boolean;
}

export interface ImagePromptItem {
  scene_label: string;
  prompt_text: string;
  negative_prompt_text: string;
  camera_and_lighting_notes: string;
  aspect_ratio: AspectRatio;
}

export interface VideoPromptScene {
  scene_number: number;
  duration_hint: string;
  shot_type: string;
  visual_prompt_text: string;
  camera_movement: string;
  subject_action_and_product_interaction: string;
  motion_and_continuity_notes: string;
}

export interface MultilingualDialogueScript {
  language: string;
  hook_line: string;
  body_lines: string[];
  cta_line: string;
  on_screen_text_cues: string[];
  delivery_and_pacing_notes: string;
  english_reference_translation: string | null;
}

export interface CaptionVariation {
  style_label: string;
  caption_text: string;
  cta_line: string;
}

export interface PlatformReachPack {
  platform: PlatformKey;
  hooks: string[];
  caption_variations: CaptionVariation[];
  seo_keywords: string[];
  hashtags: string[];
  ctas: string[];
  pinned_comments: string[];
  cover_titles: string[];
  reach_optimization_notes: string[];
}

export interface CaptionReachOptimizerOutput {
  instagram_reels: PlatformReachPack;
  youtube_shorts: PlatformReachPack;
  tiktok: PlatformReachPack;
  facebook_reels: PlatformReachPack;
  disclaimer: string;
}

export interface GeneratedUGCPack {
  text_only_notice: string;
  video_generation_mode: VideoGenerationMode;
  target_tool: string;
  image_prompts: ImagePromptItem[];
  video_prompts: VideoPromptScene[];
  dialogue_script: MultilingualDialogueScript | null;
  caption_reach_optimizer: CaptionReachOptimizerOutput;
}

export interface PromptGenerationRequest {
  project_id: string | null;
  title?: string | null;
  product_name: string;
  product_category: string;
  brand_name: string;
  product_description: string;
  target_audience: string;
  output_mode: OutputMode;
  video_generation_mode: VideoGenerationMode;
  target_tool: string;
  ugc_style: string;
  tone: string;
  aspect_ratio: AspectRatio;
  duration_seconds: number;
  language: string;
  include_english_translation: boolean;
  key_selling_points: string[];
  call_to_action_goal: string;
  reference_analysis: ReferenceImageAnalysis | null;
  model_preference?: string | null;
  ai_consent_accepted: boolean;
}

export interface PromptGenerationRecord {
  id: string;
  user_id: string;
  project_id: string | null;
  title: string;
  product_name: string;
  product_category: string;
  output_mode: OutputMode;
  target_tool: string;
  language: string;
  input_brief: Record<string, unknown>;
  generated_output: GeneratedUGCPack;
  provider_name: string;
  model_name: string;
  token_usage: Record<string, number>;
  is_favorite: boolean;
  created_at: string | null;
  updated_at: string | null;
}

export function fetchStudioStatus(signal?: AbortSignal): Promise<StudioStatusResponse> {
  return apiRequest<StudioStatusResponse>('/api/v1/studio/status', { signal });
}

export function analyzeReferenceImage(
  accessToken: string,
  params: {
    file: File;
    ai_consent_accepted: boolean;
    project_id: string;
    product_category?: string;
    notes?: string;
    model_preference?: string;
  },
  onProgress?: (percent: number) => void,
): Promise<ImageAnalysisResponse> {
  const formData = new FormData();
  formData.append('file', params.file);
  formData.append('ai_consent_accepted', params.ai_consent_accepted ? 'true' : 'false');
  formData.append('project_id', params.project_id);
  if (params.product_category) {
    formData.append('product_category', params.product_category);
  }
  if (params.notes) {
    formData.append('notes', params.notes);
  }
  if (params.model_preference) {
    formData.append('model_preference', params.model_preference);
  }

  return uploadFormDataWithProgress<ImageAnalysisResponse>(
    '/api/v1/studio/analyze-image',
    formData,
    accessToken,
    onProgress,
  );
}

export function generateStudioPrompts(
  accessToken: string,
  payload: PromptGenerationRequest,
): Promise<PromptGenerationRecord> {
  return apiRequest<PromptGenerationRecord>('/api/v1/studio/generate', {
    method: 'POST',
    accessToken,
    body: JSON.stringify(payload),
  });
}
