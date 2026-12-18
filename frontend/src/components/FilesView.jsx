import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Play,
  Download,
  Film,
  Music,
  Trash2,
  Loader2,
  AlertCircle,
  LayoutGrid,
  List,
  Shield,
  Check,
  Search,
  CheckSquare,
  Square,
  Archive,
  X,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { MediaPlayerModal } from './MediaPlayerModal';
import { formatBytes } from '../utils/preferences';

export function FilesView({ activeTasks = [], lastUpdate }) {
  const [tab, setTab] = useState('all');
  const [viewMode, setViewMode] = useState('list');
  const [sortBy, setSortBy] = useState('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [files, setFiles] = useState([]);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [movingId, setMovingId] = useState(null);

  // Batch selection state
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);

  const [errorMessage, setErrorMessage] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  const loadFiles = useCallback(async () => {
    try {
      const data = await apiClient.getFiles(tab);
      setFiles(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
      setErrorMessage(err.message || 'Failed to load media files');
    }
  }, [tab]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles, activeTasks.length, lastUpdate]);

  useEffect(() => {
    if (!confirmDeleteId) return undefined;
    const timer = setTimeout(() => setConfirmDeleteId(null), 3000);
    return () => clearTimeout(timer);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!confirmBatchDelete) return undefined;
    const timer = setTimeout(() => setConfirmBatchDelete(false), 3000);
    return () => clearTimeout(timer);
  }, [confirmBatchDelete]);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = files.slice();
    if (q) {
      list = list.filter(
        (f) =>
          String(f.title || '').toLowerCase().includes(q) ||
          String(f.filename || '').toLowerCase().includes(q)
      );
    }
    if (sortBy === 'newest') {
      list.reverse();
    } else if (sortBy === 'largest') {
      list.sort((a, b) => (b.filesize || 0) - (a.filesize || 0));
    } else if (sortBy === 'name') {
      list.sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
    }
    return list;
  }, [files, searchQuery, sortBy]);

  const totalBytes = useMemo(
    () => files.reduce((sum, f) => sum + (Number(f.filesize) || 0), 0),
    [files]
  );

  const toggleSelectId = (fileId) => {
    setSelectedIds((prev) =>
      prev.includes(fileId) ? prev.filter((id) => id !== fileId) : [...prev, fileId]
    );
  };

  const handleSelectAll = () => {
    const allIds = visibleFiles.map((f) => f.file_id);
    if (selectedIds.length === allIds.length && allIds.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(allIds);
    }
  };

  const handleDelete = async (e, fileId) => {
    e.stopPropagation();
    if (confirmDeleteId !== fileId) {
      setConfirmDeleteId(fileId);
      return;
    }
    setConfirmDeleteId(null);
    setDeletingId(fileId);
    setErrorMessage('');
    try {
      await apiClient.deleteFile(fileId);
      await loadFiles();
      setSelectedIds((prev) => prev.filter((id) => id !== fileId));
      showToast('Deleted from library');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to delete file');
    } finally {
      setDeletingId(null);
    }
  };

  const handleMoveToVault = async (e, fileId) => {
    e.stopPropagation();
    setMovingId(fileId);
    setErrorMessage('');
    try {
      await apiClient.moveFileToVault(fileId);
      await loadFiles();
      setSelectedIds((prev) => prev.filter((id) => id !== fileId));
      showToast('Moved to Private Vault');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to move file to vault');
    } finally {
      setMovingId(null);
    }
  };

  const handleBatchZip = async () => {
    if (!selectedIds.length || batchBusy) return;
    setBatchBusy(true);
    setErrorMessage('');
    try {
      await apiClient.downloadFilesZip(selectedIds);
      showToast(`Exported ${selectedIds.length} files as ZIP`);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to export ZIP');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchMoveToVault = async () => {
    if (!selectedIds.length || batchBusy) return;
    setBatchBusy(true);
    setErrorMessage('');
    try {
      for (const id of selectedIds) {
        await apiClient.moveFileToVault(id);
      }
      const count = selectedIds.length;
      setSelectedIds([]);
      setIsSelectMode(false);
      await loadFiles();
      showToast(`Moved ${count} items to Private Vault`);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to move selected files');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchDelete = async () => {
    if (!selectedIds.length || batchBusy) return;
    if (!confirmBatchDelete) {
      setConfirmBatchDelete(true);
      return;
    }
    setConfirmBatchDelete(false);
    setBatchBusy(true);
    setErrorMessage('');
    try {
      for (const id of selectedIds) {
        await apiClient.deleteFile(id);
      }
      const count = selectedIds.length;
      setSelectedIds([]);
      setIsSelectMode(false);
      await loadFiles();
      showToast(`Deleted ${count} items from library`);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to delete selected files');
    } finally {
      setBatchBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-28 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1
              className="font-display text-2xl font-extrabold tracking-tight truncate"
              style={{ color: 'var(--canvas-text)' }}
            >
              Library
            </h1>
            <span
              className="text-[11px] font-mono tabular-nums font-bold px-2.5 py-0.5 rounded-full flex-shrink-0"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--accent-text)',
                border: '1px solid var(--border-color)',
              }}
            >
              {files.length} {files.length === 1 ? 'file' : 'files'} · {formatBytes(totalBytes)}
            </span>
          </div>
          <p className="text-xs pt-0.5" style={{ color: 'var(--canvas-text-muted)' }}>
            Saved files ready to play, move to Vault, or export
          </p>
        </div>

        {/* Select + View Toggle */}
        <div className="flex items-center gap-2 flex-shrink-0">
          {files.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setIsSelectMode(!isSelectMode);
                setSelectedIds([]);
                setConfirmBatchDelete(false);
              }}
              className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 spring-press"
              style={
                isSelectMode
                  ? { backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }
                  : {
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-color)',
                    }
              }
            >
              {isSelectMode ? <CheckSquare size={14} /> : <Square size={14} />}
              <span>{isSelectMode ? 'Done' : 'Select'}</span>
            </button>
          )}

          <div
            className="flex items-center p-0.5 rounded-xl"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className="w-9 h-9 rounded-lg flex items-center justify-center transition-all"
              style={
                viewMode === 'list'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }
                  : { color: 'var(--text-muted)' }
              }
              title="List view"
              aria-label="List view"
            >
              <List size={15} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className="w-9 h-9 rounded-lg flex items-center justify-center transition-all"
              style={
                viewMode === 'grid'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }
                  : { color: 'var(--text-muted)' }
              }
              title="Grid view"
              aria-label="Grid view"
            >
              <LayoutGrid size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Filter + Search + Sort Row */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-2xl surface-muted sm:w-64 flex-shrink-0"
          style={{ borderRadius: 'var(--radius-button)' }}
        >
          {[
            { id: 'all', label: 'All' },
            { id: 'video', label: 'Videos' },
            { id: 'music', label: 'Audio' },
          ].map((t) => {
            const isActive = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className="py-2 rounded-xl text-xs font-bold transition-all spring-press"
                style={
                  isActive
                    ? {
                        backgroundColor: 'var(--accent)',
                        color: 'var(--text-on-accent)',
                      }
                    : { color: 'var(--text-secondary)' }
                }
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 flex-1">
          <div
            className="flex items-center gap-2 px-3 py-2 surface-input flex-1"
            style={{ borderRadius: 'var(--radius-button)' }}
          >
            <Search size={14} style={{ color: 'var(--text-muted)' }} className="flex-shrink-0" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles..."
              className="w-full bg-transparent text-xs font-medium focus:outline-none"
              style={{ color: 'var(--text-primary)' }}
              aria-label="Search library files"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-0.5"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort files"
            className="px-3 py-2.5 text-xs font-semibold surface-input focus:outline-none"
            style={{ borderRadius: 'var(--radius-button)', color: 'var(--text-primary)' }}
          >
            <option value="newest">Newest</option>
            <option value="largest">Largest</option>
            <option value="name">Name A-Z</option>
          </select>
        </div>
      </div>

      {/* Batch Action Bar */}
      {isSelectMode && (
        <div className="surface-card-active p-3 flex flex-wrap items-center justify-between gap-2 animate-fade-in">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSelectAll}
              className="px-3 py-2 rounded-xl text-xs font-bold spring-press"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-color)',
              }}
            >
              {selectedIds.length === visibleFiles.length && visibleFiles.length > 0
                ? 'Unselect All'
                : `Select All (${visibleFiles.length})`}
            </button>
            <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {selectedIds.length} selected
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={handleBatchZip}
              disabled={!selectedIds.length || batchBusy}
              className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 spring-press theme-btn-primary"
            >
              {batchBusy ? <Loader2 size={13} className="animate-spin" /> : <Archive size={13} />}
              <span>Download ZIP</span>
            </button>

            <button
              type="button"
              onClick={handleBatchMoveToVault}
              disabled={!selectedIds.length || batchBusy}
              className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 spring-press"
              style={{
                backgroundColor: 'var(--accent-vault-soft)',
                color: 'var(--accent-vault-text)',
                border: '1px solid var(--accent-vault)',
              }}
            >
              <Shield size={13} />
              <span>Move to Vault</span>
            </button>

            <button
              type="button"
              onClick={handleBatchDelete}
              disabled={!selectedIds.length || batchBusy}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 spring-press ${
                confirmBatchDelete ? 'bg-rose-600 text-white' : ''
              }`}
              style={
                !confirmBatchDelete
                  ? {
                      backgroundColor: 'var(--error-bg)',
                      color: 'var(--error-text)',
                      border: '1px solid var(--error-border)',
                    }
                  : undefined
              }
            >
              <Trash2 size={13} />
              <span>{confirmBatchDelete ? 'Confirm Delete' : 'Delete'}</span>
            </button>
          </div>
        </div>
      )}

      {toastMessage && (
        <div
          className="flex items-center gap-2 p-3 surface-card text-xs font-bold animate-fade-in"
          style={{ color: 'var(--accent-text)' }}
          role="status"
        >
          <Check size={14} />
          <span>{toastMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="flex items-center gap-2 p-3 surface-error text-xs font-semibold">
          <AlertCircle size={14} />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Files List / Grid */}
      {visibleFiles.length === 0 ? (
        <div className="surface-card p-10 text-center text-xs flex flex-col items-center gap-2">
          <Film size={28} style={{ color: 'var(--text-muted)' }} className="mb-1" />
          <span className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>
            {searchQuery ? 'No matching files' : 'No media saved yet'}
          </span>
          <span className="text-xs max-w-xs" style={{ color: 'var(--text-muted)' }}>
            {searchQuery
              ? 'Try a shorter search term or switch the category filter.'
              : 'Downloaded videos and audio appear here for playback, ZIP export, or moving to your Vault.'}
          </span>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleFiles.map((file) => {
            const isConfirming = confirmDeleteId === file.file_id;
            const isSelected = selectedIds.includes(file.file_id);
            return (
              <div
                key={file.file_id}
                className={`overflow-hidden flex flex-col ${
                  isSelected ? 'surface-card-active' : 'surface-card'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    isSelectMode ? toggleSelectId(file.file_id) : setSelectedMedia(file)
                  }
                  className="relative w-full aspect-video bg-slate-900 flex items-center justify-center text-left"
                >
                  {file.thumbnail ? (
                    <img src={file.thumbnail} alt={file.title} className="w-full h-full object-cover" />
                  ) : file.category === 'music' ? (
                    <Music size={22} className="text-white/80" />
                  ) : (
                    <Film size={22} className="text-white/80" />
                  )}
                  <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                    <div
                      className="w-9 h-9 rounded-full flex items-center justify-center shadow-md"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--text-on-accent)',
                      }}
                    >
                      {isSelectMode ? (
                        isSelected ? <Check size={15} /> : <Square size={14} />
                      ) : (
                        <Play size={14} fill="currentColor" />
                      )}
                    </div>
                  </div>
                </button>

                <div className="p-3 flex flex-col gap-2.5 flex-1 justify-between">
                  <div>
                    <h4 className="font-bold text-xs line-clamp-2 leading-snug" style={{ color: 'var(--text-primary)' }}>
                      {file.title}
                    </h4>
                    <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {formatBytes(file.filesize)}
                    </span>
                  </div>

                  {!isSelectMode && (
                    <div
                      className="flex items-center justify-between gap-1.5 pt-2 border-t"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <a
                        href={`/api/files/${file.file_id}/download`}
                        download={file.filename}
                        className="w-10 h-10 rounded-xl flex items-center justify-center transition-colors spring-press"
                        style={{
                          backgroundColor: 'var(--bg-surface-muted)',
                          color: 'var(--text-primary)',
                        }}
                        title="Save to device"
                        aria-label={`Save ${file.title} to device`}
                      >
                        <Download size={14} />
                      </a>

                      <button
                        type="button"
                        onClick={(e) => handleMoveToVault(e, file.file_id)}
                        disabled={movingId === file.file_id}
                        className="w-10 h-10 rounded-xl flex items-center justify-center transition-colors spring-press"
                        style={{
                          backgroundColor: 'var(--accent-vault-soft)',
                          color: 'var(--accent-vault-text)',
                        }}
                        title="Move to Private Vault"
                        aria-label={`Move ${file.title} to Private Vault`}
                      >
                        {movingId === file.file_id ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Shield size={14} />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handleDelete(e, file.file_id)}
                        disabled={deletingId === file.file_id}
                        className={`min-w-[40px] h-10 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center transition-all spring-press ${
                          isConfirming ? 'bg-rose-600 text-white' : ''
                        }`}
                        style={
                          !isConfirming
                            ? { backgroundColor: 'var(--bg-surface-muted)', color: 'var(--text-muted)' }
                            : undefined
                        }
                        title={isConfirming ? 'Tap again to confirm delete' : 'Delete file'}
                        aria-label={`Delete ${file.title}`}
                      >
                        {deletingId === file.file_id ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : isConfirming ? (
                          'Confirm'
                        ) : (
                          <Trash2 size={14} />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {visibleFiles.map((file) => {
            const isConfirming = confirmDeleteId === file.file_id;
            const isSelected = selectedIds.includes(file.file_id);
            return (
              <div
                key={file.file_id}
                className={`flex items-center justify-between p-3 gap-2.5 ${
                  isSelected ? 'surface-card-active' : 'surface-card'
                }`}
              >
                {isSelectMode && (
                  <button
                    type="button"
                    onClick={() => toggleSelectId(file.file_id)}
                    className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                    style={{ color: isSelected ? 'var(--accent-text)' : 'var(--text-muted)' }}
                    aria-label={isSelected ? `Unselect ${file.title}` : `Select ${file.title}`}
                  >
                    {isSelected ? <CheckSquare size={19} /> : <Square size={19} />}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    isSelectMode ? toggleSelectId(file.file_id) : setSelectedMedia(file)
                  }
                  className="flex items-center gap-3 min-w-0 flex-1 text-left spring-press"
                >
                  <div
                    className="w-12 h-12 rounded-xl bg-slate-900 overflow-hidden flex-shrink-0 relative flex items-center justify-center text-white"
                    style={{ border: '1px solid var(--border-color)' }}
                  >
                    {file.thumbnail ? (
                      <img src={file.thumbnail} alt={file.title} className="w-full h-full object-cover" />
                    ) : file.category === 'music' ? (
                      <Music size={18} className="text-white/80" />
                    ) : (
                      <Film size={18} className="text-white/80" />
                    )}
                    <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                      <Play size={14} fill="white" className="text-white" />
                    </div>
                  </div>

                  <div className="min-w-0 pr-1">
                    <h4 className="font-bold text-xs sm:text-sm truncate leading-snug" style={{ color: 'var(--text-primary)' }}>
                      {file.title}
                    </h4>
                    <div className="flex items-center gap-2 pt-1">
                      <span
                        className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md font-bold"
                        style={{
                          backgroundColor: 'var(--bg-surface-muted)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        {formatBytes(file.filesize)}
                      </span>
                      <span className="text-[10px] uppercase font-mono" style={{ color: 'var(--text-muted)' }}>
                        {file.category || 'media'}
                      </span>
                    </div>
                  </div>
                </button>

                {!isSelectMode && (
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <a
                      href={`/api/files/${file.file_id}/download`}
                      download={file.filename}
                      className="w-10 h-10 rounded-xl flex items-center justify-center transition-all spring-press"
                      style={{
                        backgroundColor: 'var(--bg-surface-muted)',
                        color: 'var(--text-primary)',
                      }}
                      title="Save to device"
                      aria-label={`Save ${file.title} to device`}
                    >
                      <Download size={15} />
                    </a>

                    <button
                      type="button"
                      onClick={(e) => handleMoveToVault(e, file.file_id)}
                      disabled={movingId === file.file_id}
                      className="w-10 h-10 rounded-xl flex items-center justify-center transition-all spring-press"
                      style={{
                        backgroundColor: 'var(--accent-vault-soft)',
                        color: 'var(--accent-vault-text)',
                      }}
                      title="Move to Private Vault"
                      aria-label={`Move ${file.title} to Private Vault`}
                    >
                      {movingId === file.file_id ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <Shield size={15} />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleDelete(e, file.file_id)}
                      disabled={deletingId === file.file_id}
                      className={`min-w-[40px] h-10 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center transition-all spring-press ${
                        isConfirming ? 'bg-rose-600 text-white' : ''
                      }`}
                      style={
                        !isConfirming
                          ? { backgroundColor: 'var(--bg-surface-muted)', color: 'var(--text-muted)' }
                          : undefined
                      }
                      title={isConfirming ? 'Tap again to delete' : 'Delete file'}
                      aria-label={`Delete ${file.title}`}
                    >
                      {deletingId === file.file_id ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : isConfirming ? (
                        'Confirm'
                      ) : (
                        <Trash2 size={15} />
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <MediaPlayerModal
        media={selectedMedia}
        isOpen={Boolean(selectedMedia)}
        onClose={() => setSelectedMedia(null)}
      />
    </div>
  );
}

export default FilesView;
