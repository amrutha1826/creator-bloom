import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  deleteProjectReferenceImage,
  getProjectReferenceImageUrl,
  ProjectRecord,
} from '../../services/projectsService';
import {
  analyzeReferenceImage,
  ReferenceImageAnalysis,
  StudioStatusResponse,
} from '../../services/studioService';
import { AiConsentBox } from './AiConsentBox';
import './StudioComponents.css';

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

interface ReferenceImageUploaderProps {
  accessToken: string;
  selectedProject: ProjectRecord | null;
  studioStatus: StudioStatusResponse | null;
  modelPreference: string;
  analysis: ReferenceImageAnalysis | null;
  onAnalysisChange: (next: ReferenceImageAnalysis | null) => void;
  onProjectUpdated: (updatedProject: ProjectRecord) => void;
}

function splitCommaList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export const ReferenceImageUploader: React.FC<ReferenceImageUploaderProps> = ({
  accessToken,
  selectedProject,
  studioStatus,
  modelPreference,
  analysis,
  onAnalysisChange,
  onProjectUpdated,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastUploadedPathRef = useRef<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [signedPreviewUrl, setSignedPreviewUrl] = useState<string | null>(null);
  const [analysisNotes, setAnalysisNotes] = useState('');
  const [imageConsent, setImageConsent] = useState(false);

  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Revoke object URL when file changes or component unmounts
  useEffect(() => {
    if (!selectedFile) {
      setLocalPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setLocalPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  // Reset transient state and load signed preview URL when switching projects
  useEffect(() => {
    const currentPath = selectedProject?.reference_image_path ?? null;
    if (currentPath && currentPath === lastUploadedPathRef.current) {
      // Just uploaded & analyzed in this session; keep signed URL and confirmation banner intact.
      return;
    }

    lastUploadedPathRef.current = null;
    setSelectedFile(null);
    setImageConsent(false);
    setUploadProgress(0);
    setErrorMessage(null);
    setStatusMessage(null);
    setSignedPreviewUrl(null);

    if (!currentPath || !selectedProject) {
      return;
    }

    let active = true;
    setIsLoadingPreview(true);
    getProjectReferenceImageUrl(accessToken, selectedProject.id)
      .then((res) => {
        if (active) setSignedPreviewUrl(res.signed_url);
      })
      .catch(() => {
        if (active) setSignedPreviewUrl(null);
      })
      .finally(() => {
        if (active) setIsLoadingPreview(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, selectedProject?.id, selectedProject?.reference_image_path]);

  const handleFilePicked = (event: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setImageConsent(false);

    const file = event.target.files?.[0];
    if (!file) return;

    const normalizedType = file.type.toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(normalizedType)) {
      setErrorMessage('Unsupported file format. Please choose a JPEG, PNG, or WebP image.');
      event.target.value = '';
      return;
    }

    if (file.size <= 0) {
      setErrorMessage('Selected file is empty.');
      event.target.value = '';
      return;
    }

    if (file.size > MAX_BYTES) {
      setErrorMessage('Image must be 5 MB or smaller.');
      event.target.value = '';
      return;
    }

    setSelectedFile(file);
  };

  const handleAnalyze = async () => {
    if (!selectedProject || !selectedFile || isAnalyzing || isRemoving) return;
    setErrorMessage(null);
    setStatusMessage(null);

    if (!imageConsent) {
      setErrorMessage(
        'Please review the privacy notice and check the consent box before sending this image to Gemini.',
      );
      return;
    }

    setIsAnalyzing(true);
    setUploadProgress(5);

    try {
      const response = await analyzeReferenceImage(
        accessToken,
        {
          file: selectedFile,
          ai_consent_accepted: true,
          project_id: selectedProject.id,
          product_category: selectedProject.product_category,
          notes: analysisNotes.trim(),
          model_preference: modelPreference || undefined,
        },
        (pct) => setUploadProgress(pct),
      );

      lastUploadedPathRef.current = response.storage_path;
      setSignedPreviewUrl(response.signed_url);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      onAnalysisChange(response.analysis);
      onProjectUpdated({
        ...selectedProject,
        reference_image_path: response.storage_path,
        reference_analysis: response.analysis,
      });

      // Reset consent immediately so it cannot be silently reused
      setImageConsent(false);
      setStatusMessage(
        `Image uploaded privately and analyzed with ${response.model_name} (${response.token_usage.total_tokens} tokens).`,
      );
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to analyze reference image.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRemoveProjectImage = async () => {
    if (!selectedProject || isRemoving || isAnalyzing) return;
    lastUploadedPathRef.current = null;
    setErrorMessage(null);
    setStatusMessage(null);
    setIsRemoving(true);
    try {
      const updated = await deleteProjectReferenceImage(accessToken, selectedProject.id);
      setSignedPreviewUrl(null);
      setSelectedFile(null);
      onAnalysisChange(null);
      onProjectUpdated(updated);
      setStatusMessage('Reference image removed from Storage and project.');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to remove reference image.');
    } finally {
      setIsRemoving(false);
    }
  };

  const activePreviewUrl = localPreviewUrl ?? signedPreviewUrl;
  const aiReady = Boolean(studioStatus?.ai_configured);
  const disclosure =
    studioStatus?.privacy_disclosure ??
    'Reference images are sent to the configured AI provider solely to extract visual descriptors.';

  const updateAnalysisField = <K extends keyof ReferenceImageAnalysis>(
    field: K,
    value: ReferenceImageAnalysis[K],
  ) => {
    if (!analysis) return;
    onAnalysisChange({ ...analysis, [field]: value });
  };

  return (
    <div className="cb-ref-uploader">
      <div className="cb-ref-header">
        <div>
          <h3 className="cb-ref-title">Reference Product Image &amp; Visual Analysis</h3>
          <p className="cb-ref-subtitle">
            Optional. Stored privately per user in Supabase Storage (JPEG, PNG, WebP · max 5 MB).
          </p>
        </div>
        {selectedProject?.reference_image_path && (
          <button
            type="button"
            className="cb-copy-btn"
            onClick={handleRemoveProjectImage}
            disabled={isRemoving || isAnalyzing}
          >
            {isRemoving ? <Loader2 size={13} className="cb-spin" /> : <Trash2 size={13} />}
            <span>Remove</span>
          </button>
        )}
      </div>

      {!selectedProject ? (
        <div className="cb-alert cb-alert-warn" role="status">
          <AlertCircle size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>
            Create or select a project above before uploading a reference image.
          </span>
        </div>
      ) : (
        <>
          <input
            ref={fileInputRef}
            id="cb-ref-image-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFilePicked}
            style={{ display: 'none' }}
          />

          <button
            type="button"
            className="cb-ref-dropzone"
            onClick={() => fileInputRef.current?.click()}
            disabled={isAnalyzing}
          >
            <ImagePlus size={20} style={{ color: 'var(--cb-pink-500)' }} />
            <span style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--cb-text-primary)' }}>
              {selectedFile
                ? `Selected: ${selectedFile.name}`
                : selectedProject.reference_image_path
                  ? 'Replace project reference image'
                  : 'Choose a reference product image'}
            </span>
            <span style={{ fontSize: '0.78rem', color: 'var(--cb-text-muted)' }}>
              JPEG, PNG, or WebP up to 5 MB
            </span>
          </button>

          {(activePreviewUrl || isLoadingPreview) && (
            <div className="cb-ref-preview-row">
              {isLoadingPreview ? (
                <div
                  className="cb-ref-thumb"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Loader2 size={18} className="cb-spin" />
                </div>
              ) : (
                activePreviewUrl && (
                  <img
                    src={activePreviewUrl}
                    alt="Product reference preview"
                    className="cb-ref-thumb"
                  />
                )
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--cb-text-primary)' }}>
                  {selectedFile
                    ? `Ready to upload (${(selectedFile.size / 1024).toFixed(0)} KB)`
                    : 'Private signed preview loaded'}
                </span>

                {selectedFile && (
                  <div className="cb-field">
                    <label htmlFor="ref-notes" className="cb-field-label" style={{ fontSize: '0.78rem' }}>
                      Optional analysis note
                    </label>
                    <input
                      id="ref-notes"
                      type="text"
                      className="cb-input"
                      maxLength={300}
                      placeholder="e.g., Focus on frosted glass label and warm cap"
                      value={analysisNotes}
                      onChange={(e) => setAnalysisNotes(e.target.value)}
                      disabled={isAnalyzing}
                    />
                  </div>
                )}

                {isAnalyzing && (
                  <div>
                    <div className="cb-progress-track">
                      <div className="cb-progress-bar" style={{ width: `${uploadProgress}%` }} />
                    </div>
                    <span className="cb-field-hint">
                      Uploading &amp; analyzing with Gemini ({uploadProgress}%)…
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {selectedFile && (
            <>
              <AiConsentBox
                id="cb-image-consent"
                disclosure={disclosure}
                checked={imageConsent}
                onChange={setImageConsent}
                disabled={isAnalyzing}
                label="I consent to uploading this reference image privately and sending it to Gemini for visual analysis."
              />

              <button
                type="button"
                className="cb-btn cb-btn-secondary"
                onClick={handleAnalyze}
                disabled={isAnalyzing || !imageConsent || !aiReady}
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 size={16} className="cb-spin" />
                    Analyzing Reference Image…
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    Upload &amp; Analyze Image
                  </>
                )}
              </button>
            </>
          )}

          {errorMessage && (
            <div className="cb-alert cb-alert-error" role="alert">
              <AlertCircle size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{errorMessage}</span>
            </div>
          )}

          {statusMessage && (
            <div className="cb-alert cb-alert-success" role="status">
              <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{statusMessage}</span>
            </div>
          )}

          {analysis && (
            <div className="cb-analysis-editor" aria-label="Editable Image Analysis">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.88rem', color: 'var(--cb-text-primary)' }}>
                  Extracted Visual Cues (Editable)
                </strong>
                <span className="cb-chip cb-chip-pink">Used to ground prompts</span>
              </div>

              <div className="cb-field">
                <label htmlFor="analysis-product-type" className="cb-field-label">
                  Detected product type
                </label>
                <input
                  id="analysis-product-type"
                  type="text"
                  className="cb-input"
                  value={analysis.product_type}
                  onChange={(e) => updateAnalysisField('product_type', e.target.value)}
                />
              </div>

              <div className="cb-field">
                <label htmlFor="analysis-visual-summary" className="cb-field-label">
                  Visual summary
                </label>
                <textarea
                  id="analysis-visual-summary"
                  className="cb-textarea"
                  rows={2}
                  value={analysis.visual_summary}
                  onChange={(e) => updateAnalysisField('visual_summary', e.target.value)}
                />
              </div>

              <div className="cb-output-grid-2">
                <div className="cb-field">
                  <label htmlFor="analysis-colors" className="cb-field-label">
                    Dominant colors
                  </label>
                  <input
                    id="analysis-colors"
                    type="text"
                    className="cb-input"
                    value={analysis.dominant_colors.join(', ')}
                    onChange={(e) =>
                      updateAnalysisField('dominant_colors', splitCommaList(e.target.value))
                    }
                  />
                </div>

                <div className="cb-field">
                  <label htmlFor="analysis-materials" className="cb-field-label">
                    Materials &amp; finish
                  </label>
                  <input
                    id="analysis-materials"
                    type="text"
                    className="cb-input"
                    value={analysis.materials_and_finish.join(', ')}
                    onChange={(e) =>
                      updateAnalysisField('materials_and_finish', splitCommaList(e.target.value))
                    }
                  />
                </div>
              </div>

              <div className="cb-output-grid-2">
                <div className="cb-field">
                  <label htmlFor="analysis-lighting" className="cb-field-label">
                    Suggested settings &amp; lighting
                  </label>
                  <input
                    id="analysis-lighting"
                    type="text"
                    className="cb-input"
                    value={analysis.suggested_settings_and_lighting.join(', ')}
                    onChange={(e) =>
                      updateAnalysisField(
                        'suggested_settings_and_lighting',
                        splitCommaList(e.target.value),
                      )
                    }
                  />
                </div>

                <div className="cb-field">
                  <label htmlFor="analysis-staging" className="cb-field-label">
                    UGC staging ideas
                  </label>
                  <input
                    id="analysis-staging"
                    type="text"
                    className="cb-input"
                    value={analysis.ugc_staging_ideas.join(', ')}
                    onChange={(e) =>
                      updateAnalysisField('ugc_staging_ideas', splitCommaList(e.target.value))
                    }
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
