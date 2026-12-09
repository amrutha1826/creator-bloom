import React, { useEffect, useState } from 'react';
import { FileText, Hash, Image as ImageIcon, MessageSquareQuote, Video } from 'lucide-react';
import {
  GeneratedUGCPack,
  PlatformKey,
  PlatformReachPack,
} from '../../services/studioService';
import { CopyButton } from './CopyButton';
import './StudioComponents.css';

interface PromptOutputViewerProps {
  output: GeneratedUGCPack;
  providerName?: string;
  modelName?: string;
  tokenUsage?: Record<string, number>;
  onChange?: (updated: GeneratedUGCPack) => void;
  readOnly?: boolean;
}

type OutputTab = 'video' | 'image' | 'dialogue' | 'optimizer';

const PLATFORM_LABELS: Record<PlatformKey, string> = {
  instagram_reels: 'Instagram Reels',
  youtube_shorts: 'YouTube Shorts',
  tiktok: 'TikTok',
  facebook_reels: 'Facebook Reels',
};

function formatCompleteBundleText(output: GeneratedUGCPack): string {
  const parts: string[] = [
    `CREATOR BLOOM — TEXT PROMPTS & SOCIAL COPY`,
    `Mode: ${output.video_generation_mode} | Target Tool: ${output.target_tool}`,
    ``,
  ];

  if (output.video_prompts.length > 0) {
    parts.push('=== VIDEO PROMPTS ===');
    output.video_prompts.forEach((scene) => {
      parts.push(
        `Scene ${scene.scene_number} (${scene.duration_hint} · ${scene.shot_type})\n` +
          `Prompt: ${scene.visual_prompt_text}\n` +
          `Camera: ${scene.camera_movement}\n` +
          `Action: ${scene.subject_action_and_product_interaction}\n` +
          `Continuity: ${scene.motion_and_continuity_notes}`,
      );
    });
    parts.push('');
  }

  if (output.image_prompts.length > 0) {
    parts.push('=== IMAGE PROMPTS ===');
    output.image_prompts.forEach((img, idx) => {
      parts.push(
        `${idx + 1}. ${img.scene_label} (${img.aspect_ratio})\n` +
          `Prompt: ${img.prompt_text}\n` +
          (img.negative_prompt_text ? `Avoid: ${img.negative_prompt_text}\n` : '') +
          `Camera/Lighting: ${img.camera_and_lighting_notes}`,
      );
    });
    parts.push('');
  }

  if (output.dialogue_script) {
    const d = output.dialogue_script;
    parts.push(`=== DIALOGUE SCRIPT (${d.language}) ===`);
    parts.push(`Hook: ${d.hook_line}`);
    d.body_lines.forEach((line) => parts.push(`Body: ${line}`));
    parts.push(`CTA: ${d.cta_line}`);
    if (d.on_screen_text_cues.length > 0) {
      parts.push(`On-Screen Text: ${d.on_screen_text_cues.join(' | ')}`);
    }
    parts.push(`Delivery: ${d.delivery_and_pacing_notes}`);
    if (d.english_reference_translation) {
      parts.push(`English Reference: ${d.english_reference_translation}`);
    }
    parts.push('');
  }

  parts.push('=== AI CAPTION & REACH OPTIMIZER ===');
  (Object.keys(PLATFORM_LABELS) as PlatformKey[]).forEach((key) => {
    const pack = output.caption_reach_optimizer[key];
    parts.push(`\n--- ${PLATFORM_LABELS[key]} ---`);
    parts.push(`Hooks:\n${pack.hooks.map((h) => `- ${h}`).join('\n')}`);
    pack.caption_variations.forEach((v) => {
      parts.push(`[${v.style_label}] ${v.caption_text}\nCTA: ${v.cta_line}`);
    });
    parts.push(`SEO Keywords: ${pack.seo_keywords.join(', ')}`);
    parts.push(`Hashtags: ${pack.hashtags.join(' ')}`);
    parts.push(`Cover Titles: ${pack.cover_titles.join(' | ')}`);
    parts.push(`Pinned Comments: ${pack.pinned_comments.join(' | ')}`);
    parts.push(`Reach Notes:\n${pack.reach_optimization_notes.map((n) => `- ${n}`).join('\n')}`);
  });

  parts.push(`\nDisclaimer: ${output.caption_reach_optimizer.disclaimer}`);
  return parts.join('\n');
}

function formatPlatformText(label: string, pack: PlatformReachPack): string {
  return [
    `${label}`,
    `Hooks:\n${pack.hooks.map((h) => `- ${h}`).join('\n')}`,
    `\nCaptions:\n${pack.caption_variations
      .map((c) => `[${c.style_label}]\n${c.caption_text}\nCTA: ${c.cta_line}`)
      .join('\n\n')}`,
    `\nSEO Keywords: ${pack.seo_keywords.join(', ')}`,
    `Hashtags: ${pack.hashtags.join(' ')}`,
    `CTAs: ${pack.ctas.join(' | ')}`,
    `Pinned Comments: ${pack.pinned_comments.join(' | ')}`,
    `Cover Titles: ${pack.cover_titles.join(' | ')}`,
    `Reach Notes:\n${pack.reach_optimization_notes.map((n) => `- ${n}`).join('\n')}`,
  ].join('\n');
}

export const PromptOutputViewer: React.FC<PromptOutputViewerProps> = ({
  output,
  providerName,
  modelName,
  tokenUsage,
  onChange,
  readOnly = false,
}) => {
  const defaultTab: OutputTab =
    output.video_prompts.length > 0
      ? 'video'
      : output.image_prompts.length > 0
        ? 'image'
        : 'optimizer';

  const [activeTab, setActiveTab] = useState<OutputTab>(defaultTab);
  const [activePlatform, setActivePlatform] = useState<PlatformKey>('instagram_reels');

  useEffect(() => {
    const currentTabHasContent =
      (activeTab === 'video' && output.video_prompts.length > 0) ||
      (activeTab === 'image' && output.image_prompts.length > 0) ||
      (activeTab === 'dialogue' && Boolean(output.dialogue_script)) ||
      activeTab === 'optimizer';

    if (!currentTabHasContent) {
      setActiveTab(defaultTab);
    }
  }, [activeTab, defaultTab, output]);

  const canEdit = Boolean(onChange) && !readOnly;

  const updateVideoScene = (index: number, field: 'visual_prompt_text' | 'camera_movement', val: string) => {
    if (!onChange) return;
    const next = output.video_prompts.map((item, i) =>
      i === index ? { ...item, [field]: val } : item,
    );
    onChange({ ...output, video_prompts: next });
  };

  const updateImagePrompt = (index: number, field: 'prompt_text' | 'negative_prompt_text', val: string) => {
    if (!onChange) return;
    const next = output.image_prompts.map((item, i) =>
      i === index ? { ...item, [field]: val } : item,
    );
    onChange({ ...output, image_prompts: next });
  };

  const updateCaptionVariation = (
    platform: PlatformKey,
    varIndex: number,
    captionText: string,
  ) => {
    if (!onChange) return;
    const currentPack = output.caption_reach_optimizer[platform];
    const nextVars = currentPack.caption_variations.map((v, i) =>
      i === varIndex ? { ...v, caption_text: captionText } : v,
    );
    onChange({
      ...output,
      caption_reach_optimizer: {
        ...output.caption_reach_optimizer,
        [platform]: {
          ...currentPack,
          caption_variations: nextVars,
        },
      },
    });
  };

  const currentPlatformPack = output.caption_reach_optimizer[activePlatform];
  const totalTokens = tokenUsage?.total_tokens;
  const lastVideoHint =
    output.video_prompts.length > 0
      ? output.video_prompts[output.video_prompts.length - 1].duration_hint
      : '';

  return (
    <div className="cb-output-shell">
      <div className="cb-output-topbar">
        <div className="cb-output-meta">
          <span className="cb-chip cb-chip-pink">Text Prompts Only</span>
          <span className="cb-chip">{output.video_generation_mode.replace(/_/g, ' ')}</span>
          <span className="cb-chip">{output.target_tool}</span>
          {output.video_prompts.length > 0 && lastVideoHint && (
            <span className="cb-chip">
              {output.video_prompts.length} scenes · ends {lastVideoHint.split('-').pop()?.trim()}
            </span>
          )}
          {providerName && modelName && (
            <span className="cb-chip">
              {providerName} · {modelName}
            </span>
          )}
          {typeof totalTokens === 'number' && totalTokens > 0 && (
            <span className="cb-chip">{totalTokens} tokens</span>
          )}
        </div>

        <CopyButton text={formatCompleteBundleText(output)} label="Copy Complete Output" />
      </div>

      <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--cb-text-secondary)' }}>
        {output.text_only_notice}
      </p>

      <div className="cb-tabs" role="tablist" aria-label="Prompt output sections">
        {output.video_prompts.length > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'video'}
            className={`cb-tab-btn ${activeTab === 'video' ? 'cb-tab-btn-active' : ''}`}
            onClick={() => setActiveTab('video')}
          >
            <Video size={14} style={{ marginRight: '6px', verticalAlign: '-2px' }} />
            Video Prompts ({output.video_prompts.length})
          </button>
        )}

        {output.image_prompts.length > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'image'}
            className={`cb-tab-btn ${activeTab === 'image' ? 'cb-tab-btn-active' : ''}`}
            onClick={() => setActiveTab('image')}
          >
            <ImageIcon size={14} style={{ marginRight: '6px', verticalAlign: '-2px' }} />
            Image Prompts ({output.image_prompts.length})
          </button>
        )}

        {output.dialogue_script && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'dialogue'}
            className={`cb-tab-btn ${activeTab === 'dialogue' ? 'cb-tab-btn-active' : ''}`}
            onClick={() => setActiveTab('dialogue')}
          >
            <MessageSquareQuote size={14} style={{ marginRight: '6px', verticalAlign: '-2px' }} />
            Dialogue Script
          </button>
        )}

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'optimizer'}
          className={`cb-tab-btn ${activeTab === 'optimizer' ? 'cb-tab-btn-active' : ''}`}
          onClick={() => setActiveTab('optimizer')}
        >
          <Hash size={14} style={{ marginRight: '6px', verticalAlign: '-2px' }} />
          Caption &amp; Reach Optimizer (4 Platforms)
        </button>
      </div>

      {/* Video Prompts Tab */}
      {activeTab === 'video' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {output.video_prompts.map((scene, idx) => (
            <article key={scene.scene_number} className="cb-output-card">
              <div className="cb-output-card-head">
                <div>
                  <h3 className="cb-output-card-title">
                    Scene {scene.scene_number} · {scene.shot_type}
                  </h3>
                  <span style={{ fontSize: '0.78rem', color: 'var(--cb-text-muted)' }}>
                    Duration: {scene.duration_hint}
                  </span>
                </div>
                <CopyButton text={scene.visual_prompt_text} label="Copy Prompt" />
              </div>

              <div className="cb-field">
                <label className="cb-field-label">External AI Video Prompt</label>
                <textarea
                  className="cb-textarea"
                  rows={3}
                  value={scene.visual_prompt_text}
                  readOnly={!canEdit}
                  onChange={(e) => updateVideoScene(idx, 'visual_prompt_text', e.target.value)}
                />
              </div>

              <div className="cb-output-grid-2">
                <div className="cb-field">
                  <label className="cb-field-label">Camera Movement</label>
                  <input
                    type="text"
                    className="cb-input"
                    value={scene.camera_movement}
                    readOnly={!canEdit}
                    onChange={(e) => updateVideoScene(idx, 'camera_movement', e.target.value)}
                  />
                </div>
                <div className="cb-field">
                  <label className="cb-field-label">Subject &amp; Product Interaction</label>
                  <input
                    type="text"
                    className="cb-input"
                    value={scene.subject_action_and_product_interaction}
                    readOnly
                  />
                </div>
              </div>

              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--cb-text-secondary)' }}>
                <strong>Continuity:</strong> {scene.motion_and_continuity_notes}
              </p>
            </article>
          ))}
        </div>
      )}

      {/* Image Prompts Tab */}
      {activeTab === 'image' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {output.image_prompts.map((img, idx) => (
            <article key={`${img.scene_label}-${idx}`} className="cb-output-card">
              <div className="cb-output-card-head">
                <div>
                  <h3 className="cb-output-card-title">{img.scene_label}</h3>
                  <span style={{ fontSize: '0.78rem', color: 'var(--cb-text-muted)' }}>
                    Aspect Ratio: {img.aspect_ratio}
                  </span>
                </div>
                <CopyButton text={img.prompt_text} label="Copy Prompt" />
              </div>

              <div className="cb-field">
                <label className="cb-field-label">External AI Image Prompt</label>
                <textarea
                  className="cb-textarea"
                  rows={3}
                  value={img.prompt_text}
                  readOnly={!canEdit}
                  onChange={(e) => updateImagePrompt(idx, 'prompt_text', e.target.value)}
                />
              </div>

              <div className="cb-field">
                <label className="cb-field-label">Negative Prompt (Avoid)</label>
                <input
                  type="text"
                  className="cb-input"
                  value={img.negative_prompt_text}
                  readOnly={!canEdit}
                  onChange={(e) => updateImagePrompt(idx, 'negative_prompt_text', e.target.value)}
                />
              </div>

              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--cb-text-secondary)' }}>
                <strong>Camera &amp; Lighting:</strong> {img.camera_and_lighting_notes}
              </p>
            </article>
          ))}
        </div>
      )}

      {/* Dialogue Script Tab */}
      {activeTab === 'dialogue' && output.dialogue_script && (
        <article className="cb-output-card">
          <div className="cb-output-card-head">
            <div>
              <h3 className="cb-output-card-title">
                Spoken UGC Script ({output.dialogue_script.language.toUpperCase()})
              </h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--cb-text-muted)' }}>
                {output.dialogue_script.delivery_and_pacing_notes}
              </span>
            </div>
            <CopyButton
              text={[
                output.dialogue_script.hook_line,
                ...output.dialogue_script.body_lines,
                output.dialogue_script.cta_line,
              ].join('\n')}
              label="Copy Script"
            />
          </div>

          <div className="cb-field">
            <label className="cb-field-label">Opening Hook Line</label>
            <textarea
              className="cb-textarea"
              rows={2}
              value={output.dialogue_script.hook_line}
              readOnly={!canEdit}
              onChange={(e) =>
                onChange &&
                output.dialogue_script &&
                onChange({
                  ...output,
                  dialogue_script: { ...output.dialogue_script, hook_line: e.target.value },
                })
              }
            />
          </div>

          <div className="cb-field">
            <label className="cb-field-label">Body Dialogue Lines</label>
            <textarea
              className="cb-textarea"
              rows={4}
              value={output.dialogue_script.body_lines.join('\n')}
              readOnly={!canEdit}
              onChange={(e) =>
                onChange &&
                output.dialogue_script &&
                onChange({
                  ...output,
                  dialogue_script: {
                    ...output.dialogue_script,
                    body_lines: e.target.value.split('\n'),
                  },
                })
              }
            />
          </div>

          <div className="cb-field">
            <label className="cb-field-label">Closing CTA Line</label>
            <input
              type="text"
              className="cb-input"
              value={output.dialogue_script.cta_line}
              readOnly={!canEdit}
              onChange={(e) =>
                onChange &&
                output.dialogue_script &&
                onChange({
                  ...output,
                  dialogue_script: { ...output.dialogue_script, cta_line: e.target.value },
                })
              }
            />
          </div>

          {output.dialogue_script.on_screen_text_cues.length > 0 && (
            <div>
              <strong style={{ fontSize: '0.82rem' }}>On-Screen Text Cues:</strong>
              <div className="cb-tag-list" style={{ marginTop: '6px' }}>
                {output.dialogue_script.on_screen_text_cues.map((cue, idx) => (
                  <span key={idx} className="cb-chip">
                    {cue}
                  </span>
                ))}
              </div>
            </div>
          )}

          {output.dialogue_script.english_reference_translation && (
            <div className="cb-alert cb-alert-warn">
              <FileText size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>English Reference Translation:</strong>
                <p style={{ margin: '4px 0 0' }}>
                  {output.dialogue_script.english_reference_translation}
                </p>
              </div>
            </div>
          )}
        </article>
      )}

      {/* Caption & Reach Optimizer Tab */}
      {activeTab === 'optimizer' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="cb-tabs">
            {(Object.keys(PLATFORM_LABELS) as PlatformKey[]).map((key) => (
              <button
                key={key}
                type="button"
                className={`cb-tab-btn ${activePlatform === key ? 'cb-tab-btn-active' : ''}`}
                onClick={() => setActivePlatform(key)}
              >
                {PLATFORM_LABELS[key]}
              </button>
            ))}
          </div>

          <article className="cb-output-card">
            <div className="cb-output-card-head">
              <h3 className="cb-output-card-title">{PLATFORM_LABELS[activePlatform]} Copy Pack</h3>
              <CopyButton
                text={formatPlatformText(PLATFORM_LABELS[activePlatform], currentPlatformPack)}
                label={`Copy ${PLATFORM_LABELS[activePlatform]}`}
              />
            </div>

            <div>
              <strong style={{ fontSize: '0.84rem' }}>Opening Hooks</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: '18px', fontSize: '0.88rem' }}>
                {currentPlatformPack.hooks.map((hook, idx) => (
                  <li key={idx}>{hook}</li>
                ))}
              </ul>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <strong style={{ fontSize: '0.84rem' }}>Caption Variations</strong>
              {currentPlatformPack.caption_variations.map((variation, idx) => (
                <div
                  key={`${variation.style_label}-${idx}`}
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--cb-radius-md)',
                    backgroundColor: 'var(--cb-bg-page)',
                    border: '1px solid var(--cb-border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="cb-chip cb-chip-pink">{variation.style_label}</span>
                    <CopyButton
                      text={`${variation.caption_text}\n\n${variation.cta_line}`}
                      label="Copy Caption"
                    />
                  </div>
                  <textarea
                    className="cb-textarea"
                    rows={3}
                    value={variation.caption_text}
                    readOnly={!canEdit}
                    onChange={(e) => updateCaptionVariation(activePlatform, idx, e.target.value)}
                  />
                  <span style={{ fontSize: '0.8rem', color: 'var(--cb-text-secondary)' }}>
                    <strong>CTA:</strong> {variation.cta_line}
                  </span>
                </div>
              ))}
            </div>

            <div className="cb-output-grid-2">
              <div>
                <strong style={{ fontSize: '0.84rem' }}>SEO Keywords</strong>
                <div className="cb-tag-list" style={{ marginTop: '6px' }}>
                  {currentPlatformPack.seo_keywords.map((kw, idx) => (
                    <span key={idx} className="cb-chip">
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.84rem' }}>Hashtags</strong>
                  <CopyButton text={currentPlatformPack.hashtags.join(' ')} label="Copy Tags" />
                </div>
                <div className="cb-tag-list" style={{ marginTop: '6px' }}>
                  {currentPlatformPack.hashtags.map((tag, idx) => (
                    <span key={idx} className="cb-chip cb-chip-pink">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="cb-output-grid-2">
              <div>
                <strong style={{ fontSize: '0.84rem' }}>Cover Titles</strong>
                <ul style={{ margin: '6px 0 0', paddingLeft: '18px', fontSize: '0.86rem' }}>
                  {currentPlatformPack.cover_titles.map((title, idx) => (
                    <li key={idx}>{title}</li>
                  ))}
                </ul>
              </div>
              <div>
                <strong style={{ fontSize: '0.84rem' }}>Pinned Comments &amp; CTAs</strong>
                <ul style={{ margin: '6px 0 0', paddingLeft: '18px', fontSize: '0.86rem' }}>
                  {currentPlatformPack.pinned_comments.map((pc, idx) => (
                    <li key={`pc-${idx}`}>Pin: {pc}</li>
                  ))}
                  {currentPlatformPack.ctas.map((cta, idx) => (
                    <li key={`cta-${idx}`}>CTA: {cta}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div>
              <strong style={{ fontSize: '0.84rem' }}>Reach Optimization Notes</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: '18px', fontSize: '0.86rem', color: 'var(--cb-text-secondary)' }}>
                {currentPlatformPack.reach_optimization_notes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>

            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--cb-text-muted)' }}>
              {output.caption_reach_optimizer.disclaimer}
            </p>
          </article>
        </div>
      )}
    </div>
  );
};
