import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  History,
  Loader2,
  Save,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { PromptOutputViewer } from '../components/studio/PromptOutputViewer';
import { PRODUCT_CATEGORIES } from '../constants/studioOptions';
import { useAuth } from '../context/AuthContext';
import { listProjects, ProjectRecord } from '../services/projectsService';
import {
  deletePromptGeneration,
  listPromptGenerations,
  updatePromptGeneration,
} from '../services/promptsService';
import { PromptGenerationRecord } from '../services/studioService';
import './StudioPages.css';

export const HistoryPage: React.FC = () => {
  const { accessToken } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [prompts, setPrompts] = useState<PromptGenerationRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState(searchParams.get('projectId') ?? '');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Metadata editing for selected prompt
  const [editTitle, setEditTitle] = useState('');
  const [editProjectId, setEditProjectId] = useState('');
  const [isSavingMeta, setIsSavingMeta] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const selectedPrompt = prompts.find((p) => p.id === selectedId) ?? null;

  useEffect(() => {
    if (!accessToken) return;
    listProjects(accessToken)
      .then(setProjects)
      .catch(() => undefined);
  }, [accessToken]);

  const loadHistory = useCallback(
    async (signal?: AbortSignal) => {
      if (!accessToken) return;
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const rows = await listPromptGenerations(
          accessToken,
          {
            project_id: projectFilter || undefined,
            product_category: categoryFilter || undefined,
            favorites_only: favoritesOnly,
            search: search || undefined,
          },
          signal,
        );
        if (signal?.aborted) return;
        setPrompts(rows);
        setSelectedId((prev) =>
          prev && rows.some((r) => r.id === prev) ? prev : (rows[0]?.id ?? null),
        );
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setErrorMessage(err instanceof Error ? err.message : 'Unable to load prompt history.');
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [accessToken, categoryFilter, favoritesOnly, projectFilter, search],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadHistory(controller.signal);
    return () => controller.abort();
  }, [loadHistory]);

  useEffect(() => {
    setConfirmDeleteId(null);
    if (selectedPrompt) {
      setEditTitle(selectedPrompt.title);
      setEditProjectId(selectedPrompt.project_id ?? '');
    }
  }, [selectedPrompt]);

  const handleToggleFavorite = async (record: PromptGenerationRecord) => {
    if (!accessToken) return;
    setErrorMessage(null);
    try {
      const updated = await updatePromptGeneration(accessToken, record.id, {
        is_favorite: !record.is_favorite,
      });
      setPrompts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update favorite status.');
    }
  };

  const handleSaveMetadata = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !selectedPrompt || isSavingMeta) return;
    setErrorMessage(null);
    setStatusMessage(null);

    if (!editTitle.trim()) {
      setErrorMessage('Title cannot be empty.');
      return;
    }

    setIsSavingMeta(true);
    try {
      const updated = await updatePromptGeneration(accessToken, selectedPrompt.id, {
        title: editTitle.trim(),
        project_id: editProjectId || null,
        clear_project: !editProjectId,
      });
      setPrompts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setStatusMessage('Prompt metadata updated.');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save metadata.');
    } finally {
      setIsSavingMeta(false);
    }
  };

  const handleDelete = async (generationId: string) => {
    if (!accessToken || isDeleting) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setIsDeleting(true);
    try {
      await deletePromptGeneration(accessToken, generationId);
      const remaining = prompts.filter((p) => p.id !== generationId);
      setPrompts(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      setConfirmDeleteId(null);
      setStatusMessage('Prompt record deleted.');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete prompt record.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleOpenInStudio = (record: PromptGenerationRecord) => {
    navigate('/studio', { state: { loadGeneration: record } });
  };

  return (
    <div className="cb-container cb-workspace">
      <header className="cb-workspace-header">
        <div>
          <span className="cb-eyebrow">
            <History size={14} />
            Saved Prompt Library
          </span>
          <h1 className="cb-workspace-title">Prompt History</h1>
          <p className="cb-workspace-subtitle">
            Search, filter, favorite, edit metadata, and reuse your saved prompt bundles.
          </p>
        </div>
      </header>

      <div className="cb-filter-bar">
        <div className="cb-field">
          <label htmlFor="history-search" className="cb-field-label">
            Search title or product
          </label>
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--cb-text-muted)',
              }}
            />
            <input
              id="history-search"
              type="search"
              className="cb-input"
              style={{ paddingLeft: '36px' }}
              placeholder="e.g. Serum (30ml)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="cb-field">
          <label htmlFor="history-category" className="cb-field-label">
            Category
          </label>
          <select
            id="history-category"
            className="cb-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">All categories</option>
            {PRODUCT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="cb-field">
          <label htmlFor="history-project" className="cb-field-label">
            Project
          </label>
          <select
            id="history-project"
            className="cb-select"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
          >
            <option value="">All projects</option>
            {projects.map((proj) => (
              <option key={proj.id} value={proj.id}>
                {proj.title}
              </option>
            ))}
          </select>
        </div>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.86rem',
            fontWeight: 600,
            paddingTop: '20px',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={favoritesOnly}
            onChange={(e) => setFavoritesOnly(e.target.checked)}
            style={{ accentColor: 'var(--cb-pink-500)' }}
          />
          <span>Favorites only</span>
        </label>
      </div>

      {errorMessage && (
        <div className="cb-alert cb-alert-error" role="alert" style={{ marginBottom: '18px' }}>
          <AlertCircle size={18} />
          <span>{errorMessage}</span>
        </div>
      )}

      {statusMessage && (
        <div className="cb-alert cb-alert-success" role="status" style={{ marginBottom: '18px' }}>
          <CheckCircle2 size={18} />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="cb-split-grid">
        <section className="cb-panel-card" aria-label="Saved prompts list">
          {isLoading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', paddingBlock: '16px' }}>
              <Loader2 size={18} className="cb-spin" />
              <span>Loading prompt history…</span>
            </div>
          ) : prompts.length === 0 ? (
            <div className="cb-empty-panel" style={{ padding: '28px 18px' }}>
              <p style={{ margin: 0, color: 'var(--cb-text-secondary)' }}>
                No saved prompt generations match your current filters.
              </p>
            </div>
          ) : (
            <div className="cb-list-stack">
              {prompts.map((item) => (
                <div
                  key={item.id}
                  className={`cb-list-item ${selectedId === item.id ? 'cb-list-item-active' : ''}`}
                  onClick={() => setSelectedId(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(item.id);
                    }
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'flex-start' }}>
                    <strong style={{ fontSize: '0.94rem' }}>{item.title}</strong>
                    <button
                      type="button"
                      className="cb-copy-btn"
                      aria-label={item.is_favorite ? 'Remove favorite' : 'Mark as favorite'}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleFavorite(item);
                      }}
                    >
                      <Star
                        size={14}
                        fill={item.is_favorite ? 'var(--cb-pink-500)' : 'none'}
                        color={item.is_favorite ? 'var(--cb-pink-500)' : 'currentColor'}
                      />
                    </button>
                  </div>

                  <div className="cb-tag-list">
                    <span className="cb-chip cb-chip-pink">{item.product_category}</span>
                    <span className="cb-chip">{item.model_name}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-label="Saved prompt detail">
          {!selectedPrompt ? (
            <div className="cb-empty-panel">
              <History size={24} style={{ color: 'var(--cb-pink-500)' }} />
              <h2 style={{ margin: 0, fontFamily: 'var(--cb-font-display)', fontSize: '1.5rem' }}>
                Select a saved prompt to inspect
              </h2>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <form className="cb-panel-card" onSubmit={handleSaveMetadata} noValidate>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                  <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Saved Brief Metadata</h2>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="cb-btn cb-btn-primary"
                      style={{ padding: '7px 14px', fontSize: '0.82rem' }}
                      onClick={() => handleOpenInStudio(selectedPrompt)}
                    >
                      <Sparkles size={14} />
                      Load in Studio
                    </button>
                    {confirmDeleteId === selectedPrompt.id ? (
                      <button
                        type="button"
                        className="cb-btn cb-btn-primary"
                        style={{ padding: '7px 14px', fontSize: '0.82rem' }}
                        onClick={() => handleDelete(selectedPrompt.id)}
                        disabled={isDeleting}
                      >
                        {isDeleting ? 'Deleting…' : 'Confirm Delete'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="cb-copy-btn"
                        onClick={() => setConfirmDeleteId(selectedPrompt.id)}
                      >
                        <Trash2 size={14} />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="cb-form-grid-2">
                  <div className="cb-field">
                    <label htmlFor="history-edit-title" className="cb-field-label">
                      Title
                    </label>
                    <input
                      id="history-edit-title"
                      type="text"
                      className="cb-input"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                  </div>

                  <div className="cb-field">
                    <label htmlFor="history-edit-project" className="cb-field-label">
                      Linked project
                    </label>
                    <select
                      id="history-edit-project"
                      className="cb-select"
                      value={editProjectId}
                      onChange={(e) => setEditProjectId(e.target.value)}
                    >
                      <option value="">Unlinked / Standalone</option>
                      {projects.map((proj) => (
                        <option key={proj.id} value={proj.id}>
                          {proj.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="cb-btn cb-btn-secondary" disabled={isSavingMeta}>
                    <Save size={15} />
                    {isSavingMeta ? 'Saving…' : 'Save Metadata'}
                  </button>
                </div>
              </form>

              <PromptOutputViewer
                output={selectedPrompt.generated_output}
                providerName={selectedPrompt.provider_name}
                modelName={selectedPrompt.model_name}
                tokenUsage={selectedPrompt.token_usage}
                readOnly
              />
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
