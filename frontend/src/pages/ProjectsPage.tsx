import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  FolderKanban,
  History,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { LANGUAGE_OPTIONS, PRODUCT_CATEGORIES } from '../constants/studioOptions';
import { useAuth } from '../context/AuthContext';
import {
  createProject,
  deleteProject,
  deleteProjectReferenceImage,
  getProjectReferenceImageUrl,
  listProjects,
  ProjectRecord,
  updateProject,
} from '../services/projectsService';
import './StudioPages.css';

export const ProjectsPage: React.FC = () => {
  const { accessToken } = useAuth();

  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Create form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createProduct, setCreateProduct] = useState('');
  const [createCategory, setCreateCategory] = useState<string>(PRODUCT_CATEGORIES[0]);
  const [createBrand, setCreateBrand] = useState('');
  const [createAudience, setCreateAudience] = useState('');
  const [createLang, setCreateLang] = useState('en');
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);

  // Edit form
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editProduct, setEditProduct] = useState('');
  const [editCategory, setEditCategory] = useState<string>(PRODUCT_CATEGORIES[0]);
  const [editBrand, setEditBrand] = useState('');
  const [editAudience, setEditAudience] = useState('');
  const [editLang, setEditLang] = useState('en');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete & Signed URL
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [signedImageUrl, setSignedImageUrl] = useState<string | null>(null);
  const [isLoadingImage, setIsLoadingImage] = useState(false);

  const selectedProject = projects.find((p) => p.id === selectedId) ?? null;

  const loadProjects = useCallback(async () => {
    if (!accessToken) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const rows = await listProjects(accessToken, categoryFilter || undefined);
      setProjects(rows);
      setSelectedId((prev) =>
        prev && rows.some((r) => r.id === prev) ? prev : (rows[0]?.id ?? null),
      );
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load projects.');
    } finally {
      setIsLoading(false);
    }
  }, [accessToken, categoryFilter]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    setIsEditing(false);
    setConfirmDeleteId(null);
    setSignedImageUrl(null);

    if (!accessToken || !selectedProject?.reference_image_path) {
      return;
    }

    let active = true;
    setIsLoadingImage(true);
    getProjectReferenceImageUrl(accessToken, selectedProject.id)
      .then((res) => {
        if (active) setSignedImageUrl(res.signed_url);
      })
      .catch(() => {
        if (active) setSignedImageUrl(null);
      })
      .finally(() => {
        if (active) setIsLoadingImage(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, selectedProject?.id, selectedProject?.reference_image_path]);

  const startEdit = (proj: ProjectRecord) => {
    setEditTitle(proj.title);
    setEditProduct(proj.product_name);
    setEditCategory(proj.product_category);
    setEditBrand(proj.brand_name);
    setEditAudience(proj.target_audience);
    setEditLang(proj.preferred_language || 'en');
    setIsEditing(true);
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || isSubmittingCreate) return;
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!createTitle.trim() || !createProduct.trim()) {
      setErrorMessage('Project title and product name are required.');
      return;
    }

    setIsSubmittingCreate(true);
    try {
      const created = await createProject(accessToken, {
        title: createTitle.trim(),
        product_name: createProduct.trim(),
        product_category: createCategory,
        brand_name: createBrand.trim(),
        target_audience: createAudience.trim(),
        preferred_language: createLang,
      });
      setProjects((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setCreateTitle('');
      setCreateProduct('');
      setCreateBrand('');
      setCreateAudience('');
      setShowCreateForm(false);
      setSuccessMessage(`Project "${created.title}" created.`);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to create project.');
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  const handleSaveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !selectedProject || isSavingEdit) return;
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!editTitle.trim() || !editProduct.trim()) {
      setErrorMessage('Project title and product name cannot be empty.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const updated = await updateProject(accessToken, selectedProject.id, {
        title: editTitle.trim(),
        product_name: editProduct.trim(),
        product_category: editCategory,
        brand_name: editBrand.trim(),
        target_audience: editAudience.trim(),
        preferred_language: editLang,
      });
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setIsEditing(false);
      setSuccessMessage('Project updated.');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update project.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDelete = async (projectId: string) => {
    if (!accessToken || isDeleting) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsDeleting(true);
    try {
      await deleteProject(accessToken, projectId);
      const remaining = projects.filter((p) => p.id !== projectId);
      setProjects(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      setConfirmDeleteId(null);
      setSuccessMessage('Project deleted.');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete project.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRemoveImage = async (projectId: string) => {
    if (!accessToken) return;
    setErrorMessage(null);
    try {
      const updated = await deleteProjectReferenceImage(accessToken, projectId);
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setSignedImageUrl(null);
      setSuccessMessage('Reference image removed from project and Storage.');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to remove reference image.');
    }
  };

  return (
    <div className="cb-container cb-workspace">
      <header className="cb-workspace-header">
        <div>
          <span className="cb-eyebrow">
            <FolderKanban size={14} />
            Private Campaign Workspaces
          </span>
          <h1 className="cb-workspace-title">Projects</h1>
          <p className="cb-workspace-subtitle">
            Organize products across any category and manage private reference images.
          </p>
        </div>

        <button
          type="button"
          className="cb-btn cb-btn-primary"
          onClick={() => setShowCreateForm((prev) => !prev)}
        >
          <Plus size={16} />
          {showCreateForm ? 'Close Form' : 'New Project'}
        </button>
      </header>

      {errorMessage && (
        <div className="cb-alert cb-alert-error" role="alert" style={{ marginBottom: '18px' }}>
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div className="cb-alert cb-alert-success" role="status" style={{ marginBottom: '18px' }}>
          <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{successMessage}</span>
        </div>
      )}

      {showCreateForm && (
        <form
          className="cb-panel-card"
          onSubmit={handleCreate}
          style={{ marginBottom: '24px' }}
          noValidate
        >
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Create New Project</h2>
          <div className="cb-form-grid-3">
            <div className="cb-field">
              <label htmlFor="create-proj-title" className="cb-field-label">
                Project title *
              </label>
              <input
                id="create-proj-title"
                type="text"
                className="cb-input"
                placeholder="Summer Glow Campaign"
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                required
              />
            </div>
            <div className="cb-field">
              <label htmlFor="create-proj-product" className="cb-field-label">
                Product name *
              </label>
              <input
                id="create-proj-product"
                type="text"
                className="cb-input"
                placeholder="Barrier Mist"
                value={createProduct}
                onChange={(e) => setCreateProduct(e.target.value)}
                required
              />
            </div>
            <div className="cb-field">
              <label htmlFor="create-proj-cat" className="cb-field-label">
                Product category *
              </label>
              <select
                id="create-proj-cat"
                className="cb-select"
                value={createCategory}
                onChange={(e) => setCreateCategory(e.target.value)}
              >
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="cb-form-grid-3">
            <div className="cb-field">
              <label htmlFor="create-proj-brand" className="cb-field-label">
                Brand name
              </label>
              <input
                id="create-proj-brand"
                type="text"
                className="cb-input"
                value={createBrand}
                onChange={(e) => setCreateBrand(e.target.value)}
              />
            </div>
            <div className="cb-field">
              <label htmlFor="create-proj-audience" className="cb-field-label">
                Target audience
              </label>
              <input
                id="create-proj-audience"
                type="text"
                className="cb-input"
                value={createAudience}
                onChange={(e) => setCreateAudience(e.target.value)}
              />
            </div>
            <div className="cb-field">
              <label htmlFor="create-proj-lang" className="cb-field-label">
                Preferred language
              </label>
              <select
                id="create-proj-lang"
                className="cb-select"
                value={createLang}
                onChange={(e) => setCreateLang(e.target.value)}
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.value} value={lang.value}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button
              type="button"
              className="cb-btn cb-btn-secondary"
              onClick={() => setShowCreateForm(false)}
            >
              Cancel
            </button>
            <button type="submit" className="cb-btn cb-btn-primary" disabled={isSubmittingCreate}>
              {isSubmittingCreate ? (
                <>
                  <Loader2 size={16} className="cb-spin" />
                  Creating…
                </>
              ) : (
                'Create Project'
              )}
            </button>
          </div>
        </form>
      )}

      <div className="cb-split-grid">
        {/* Left List */}
        <section className="cb-panel-card" aria-label="Projects list">
          <div className="cb-field">
            <label htmlFor="proj-filter-cat" className="cb-field-label">
              Filter by category
            </label>
            <select
              id="proj-filter-cat"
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

          {isLoading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', paddingBlock: '16px' }}>
              <Loader2 size={18} className="cb-spin" />
              <span>Loading projects…</span>
            </div>
          ) : projects.length === 0 ? (
            <div className="cb-empty-panel" style={{ padding: '28px 18px' }}>
              <p style={{ margin: 0, color: 'var(--cb-text-secondary)' }}>
                No projects found yet. Create your first project to organize prompts and reference
                images.
              </p>
            </div>
          ) : (
            <div className="cb-list-stack">
              {projects.map((proj) => (
                <button
                  key={proj.id}
                  type="button"
                  className={`cb-list-item ${selectedId === proj.id ? 'cb-list-item-active' : ''}`}
                  onClick={() => setSelectedId(proj.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <strong style={{ fontSize: '0.96rem', color: 'var(--cb-text-primary)' }}>
                      {proj.title}
                    </strong>
                    <span className="cb-chip cb-chip-pink">{proj.product_category}</span>
                  </div>
                  <span style={{ fontSize: '0.84rem', color: 'var(--cb-text-secondary)' }}>
                    {proj.product_name}
                    {proj.brand_name ? ` · ${proj.brand_name}` : ''}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Right Detail */}
        <section aria-label="Project details">
          {!selectedProject ? (
            <div className="cb-empty-panel">
              <FolderKanban size={24} style={{ color: 'var(--cb-pink-500)' }} />
              <h2 style={{ margin: 0, fontFamily: 'var(--cb-font-display)', fontSize: '1.5rem' }}>
                Select a project to view details
              </h2>
            </div>
          ) : isEditing ? (
            <form className="cb-panel-card" onSubmit={handleSaveEdit} noValidate>
              <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Edit Project</h2>
              <div className="cb-form-grid-2">
                <div className="cb-field">
                  <label htmlFor="edit-proj-title" className="cb-field-label">
                    Title
                  </label>
                  <input
                    id="edit-proj-title"
                    type="text"
                    className="cb-input"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="cb-field">
                  <label htmlFor="edit-proj-product" className="cb-field-label">
                    Product name
                  </label>
                  <input
                    id="edit-proj-product"
                    type="text"
                    className="cb-input"
                    value={editProduct}
                    onChange={(e) => setEditProduct(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="cb-form-grid-2">
                <div className="cb-field">
                  <label htmlFor="edit-proj-cat" className="cb-field-label">
                    Category
                  </label>
                  <select
                    id="edit-proj-cat"
                    className="cb-select"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                  >
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="cb-field">
                  <label htmlFor="edit-proj-lang" className="cb-field-label">
                    Preferred language
                  </label>
                  <select
                    id="edit-proj-lang"
                    className="cb-select"
                    value={editLang}
                    onChange={(e) => setEditLang(e.target.value)}
                  >
                    {LANGUAGE_OPTIONS.map((lang) => (
                      <option key={lang.value} value={lang.value}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="cb-form-grid-2">
                <div className="cb-field">
                  <label htmlFor="edit-proj-brand" className="cb-field-label">
                    Brand name
                  </label>
                  <input
                    id="edit-proj-brand"
                    type="text"
                    className="cb-input"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                  />
                </div>
                <div className="cb-field">
                  <label htmlFor="edit-proj-audience" className="cb-field-label">
                    Target audience
                  </label>
                  <input
                    id="edit-proj-audience"
                    type="text"
                    className="cb-input"
                    value={editAudience}
                    onChange={(e) => setEditAudience(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  className="cb-btn cb-btn-secondary"
                  onClick={() => setIsEditing(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="cb-btn cb-btn-primary" disabled={isSavingEdit}>
                  {isSavingEdit ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          ) : (
            <div className="cb-panel-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <span className="cb-chip cb-chip-pink">{selectedProject.product_category}</span>
                  <h2 style={{ margin: '10px 0 4px', fontFamily: 'var(--cb-font-display)', fontSize: '1.8rem' }}>
                    {selectedProject.title}
                  </h2>
                  <p style={{ margin: 0, color: 'var(--cb-text-secondary)' }}>
                    {selectedProject.product_name}
                    {selectedProject.brand_name ? ` · ${selectedProject.brand_name}` : ''}
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                  <button
                    type="button"
                    className="cb-copy-btn"
                    onClick={() => startEdit(selectedProject)}
                  >
                    <Edit3 size={13} />
                    <span>Edit</span>
                  </button>
                  {confirmDeleteId === selectedProject.id ? (
                    <button
                      type="button"
                      className="cb-btn cb-btn-primary"
                      style={{ padding: '6px 14px', fontSize: '0.8rem' }}
                      onClick={() => handleDelete(selectedProject.id)}
                      disabled={isDeleting}
                    >
                      {isDeleting ? 'Deleting…' : 'Confirm Delete'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="cb-copy-btn"
                      onClick={() => setConfirmDeleteId(selectedProject.id)}
                    >
                      <Trash2 size={13} />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>

              <dl className="cb-meta-list">
                <div className="cb-meta-item">
                  <dt>Target audience</dt>
                  <dd>{selectedProject.target_audience || 'Not specified'}</dd>
                </div>
                <div className="cb-meta-item">
                  <dt>Preferred language</dt>
                  <dd>{selectedProject.preferred_language.toUpperCase()}</dd>
                </div>
              </dl>

              {selectedProject.reference_image_path && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.88rem' }}>Private Reference Image (Signed URL)</strong>
                    <button
                      type="button"
                      className="cb-copy-btn"
                      onClick={() => handleRemoveImage(selectedProject.id)}
                    >
                      <Trash2 size={13} />
                      <span>Remove Image</span>
                    </button>
                  </div>
                  {isLoadingImage ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Loader2 size={16} className="cb-spin" />
                      <span>Fetching signed preview…</span>
                    </div>
                  ) : (
                    signedImageUrl && (
                      <img
                        src={signedImageUrl}
                        alt={`${selectedProject.product_name} reference`}
                        className="cb-project-preview-img"
                      />
                    )
                  )}

                  {selectedProject.reference_analysis && (
                    <div className="cb-inline-project-box">
                      <strong style={{ fontSize: '0.84rem' }}>
                        Saved Visual Analysis: {selectedProject.reference_analysis.product_type}
                      </strong>
                      <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--cb-text-secondary)' }}>
                        {selectedProject.reference_analysis.visual_summary}
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', paddingTop: '6px' }}>
                <Link to={`/studio?projectId=${selectedProject.id}`} className="cb-btn cb-btn-primary">
                  <Sparkles size={16} />
                  Open in Studio
                </Link>
                <Link to={`/history?projectId=${selectedProject.id}`} className="cb-btn cb-btn-secondary">
                  <History size={16} />
                  View Saved Prompts
                </Link>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
