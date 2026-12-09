export const PRODUCT_CATEGORIES = [
  'Skincare & Beauty',
  'Consumer Tech',
  'Home & Kitchen',
  'Health & Wellness',
  'Food & Beverage',
  'SaaS & Digital Apps',
  'Pet Care',
  'Fashion & Accessories',
  'Fitness & Gear',
  'Multi-Category / Agency',
  'Other',
] as const;

export const LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English (en)' },
  { value: 'es', label: 'Spanish (es)' },
  { value: 'fr', label: 'French (fr)' },
  { value: 'de', label: 'German (de)' },
  { value: 'pt', label: 'Portuguese (pt)' },
  { value: 'ar', label: 'Arabic (ar)' },
  { value: 'ur', label: 'Urdu (ur)' },
  { value: 'ja', label: 'Japanese (ja)' },
] as const;

export const OUTPUT_MODES = [
  {
    value: 'full_ugc_bundle',
    label: 'Full UGC Bundle',
    hint: 'Image prompts, video scenes, dialogue script & 4-platform Caption/Reach Optimizer',
  },
  {
    value: 'video_prompt',
    label: 'Video Prompts + Copy',
    hint: 'Scene-by-scene video prompts, dialogue script & 4-platform Caption/Reach Optimizer',
  },
  {
    value: 'image_prompt',
    label: 'Image Prompts + Copy',
    hint: 'External AI image prompts & 4-platform Caption/Reach Optimizer',
  },
  {
    value: 'caption_pack',
    label: 'Caption & Reach Optimizer Only',
    hint: 'Reels, Shorts, TikTok & Facebook Reels copy, hooks, SEO & hashtags only',
  },
] as const;

export const VIDEO_GENERATION_MODES = [
  {
    value: 'text_to_video',
    label: 'Text-to-Video',
    hint: 'Self-contained prompts generated from your brief without requiring an initial keyframe.',
  },
  {
    value: 'image_to_video',
    label: 'Image-to-Video',
    hint: 'Motion & camera prompts anchored to a product reference image as Scene 1.',
  },
] as const;

export const TARGET_TOOLS = [
  'Sora',
  'Kling',
  'Runway Gen-4',
  'Google Veo',
  'Luma Dream Machine',
  'Midjourney',
  'Flux',
  'Google Imagen',
  'Generic External AI Tool',
] as const;

export const UGC_STYLES = [
  { value: 'authentic_creator_review', label: 'Authentic Creator Review' },
  { value: 'problem_solution', label: 'Problem → Solution' },
  { value: 'unboxing_first_impression', label: 'Unboxing & First Impression' },
  { value: 'day_in_the_life', label: 'Day-in-the-Life Integration' },
  { value: 'side_by_side_demo', label: 'Hands-On Product Demo' },
  { value: 'tutorial_how_to', label: 'Quick How-To / Tutorial' },
  { value: 'testimonial', label: 'Customer Testimonial' },
] as const;

export const CREATOR_TONES = [
  { value: 'warm_authentic', label: 'Warm & Authentic' },
  { value: 'editorial_luxury', label: 'Editorial & Refined' },
  { value: 'energetic_playful', label: 'Energetic & Conversational' },
  { value: 'educational_expert', label: 'Clear & Educational' },
  { value: 'calm_minimalist', label: 'Calm & Minimalist' },
] as const;

export const ASPECT_RATIOS = ['9:16', '16:9', '1:1', '4:5'] as const;
