import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowDownCircle,
  CheckCircle,
  Sparkles,
  Folder,
  ArrowRight,
  RotateCw,
  AlertCircle,
  Loader2,
  Trash2,
  Lock,
  WifiOff,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { ActiveDownloadCard } from './ActiveDownloadCard';
import { formatBytes } from '../utils/preferences';

export function DownloadsView({
  activeTasks = [],
  lastUpdate,
  connectionState = 'connected',
  onGoToHome,
  onGoToFiles,
}) {
  const [historyTasks, setHistoryTasks] = useState([]);
  const [retryingId, setRetryingId] = useState(null);
  const [retryError, setRetryError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const loadHistory = useCallback(async () => {
    const items = await apiClient.getDownloadsHistory();
    setHistoryTasks(items);
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, activeTasks.length, lastUpdate]);

  useEffect(() => {
    if (!confirmClear) return undefined;
    const t = setTimeout(() => setConfirmClear(false), 3000);
    return () => clearTimeout(t);
  }, [confirmClear]);

  const activeIds = useMemo(
    () => new Set(activeTasks.map((t) => t.task_id)),
    [activeTasks]
  );

  // Merge any active/queued items from DB that SSE hasn't emitted yet
  const mergedActiveTasks = useMemo(() => {
    const map = new Map();
    for (const t of activeTasks) {
      map.set(t.task_id, t);
    }
    for (const t of historyTasks) {
      if (
        (t.status === 'downloading' || t.status === 'paused' || t.status === 'queued') &&
        !map.has(t.task_id)
      ) {
        map.set(t.task_id, t);
      }
    }
    const order = { downloading: 0, paused: 1, queued: 2 };
    return Array.from(map.values()).sort(
      (a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3)
    );
  }, [activeTasks, historyTasks]);

  const pastTasks = useMemo(
    () =>
      historyTasks.filter(
        (t) =>
          !activeIds.has(t.task_id) &&
          t.status !== 'downloading' &&
          t.status !== 'paused' &&
          t.status !== 'queued'
      ),
    [historyTasks, activeIds]
  );

  const handleRetry = async (task) => {
    if (!task?.url || retryingId) return;
    setRetryingId(task.task_id);
    setRetryError('');
    try {
      await apiClient.startDownload({
        url: task.url,
        format_id: task.format_id || 'best',
        is_audio: Boolean(task.is_audio),
        in_vault: Boolean(task.in_vault),
      });
      await loadHistory();
    } catch (err) {
      setRetryError(err.message || 'Retry failed');
    } finally {
      setRetryingId(null);
    }
  };

  const handleClearHistory = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    setClearing(true);
    setRetryError('');
    try {
      await apiClient.clearDownloadsHistory();
      await loadHistory();
    } catch (err) {
      setRetryError(err.message || 'Failed to clear history');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-28 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2
            className="font-display text-2xl font-extrabold tracking-tight"
            style={{ color: 'var(--canvas-text)' }}
          >
            Transfers
          </h2>
          <p className="text-xs" style={{ color: 'var(--canvas-text-muted)' }}>
            Active queue and recent transfer history
          </p>
        </div>

        <div className="flex items-center gap-2">
          {connectionState === 'reconnecting' && (
            <span
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold"
              style={{
                backgroundColor: 'var(--error-bg)',
                color: 'var(--error-text)',
                border: '1px solid var(--error-border)',
              }}
            >
              <WifiOff size={12} />
              <span>Reconnecting</span>
            </span>
          )}

          {pastTasks.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              disabled={clearing}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 spring-press ${
                confirmClear ? 'bg-rose-600 text-white' : ''
              }`}
              style={
                !confirmClear
                  ? {
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-color)',
                    }
                  : undefined
              }
            >
              {clearing ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Trash2 size={13} />
              )}
              <span>{confirmClear ? 'Confirm Clear' : 'Clear History'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Active Queue Section */}
      {mergedActiveTasks.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-xs font-bold px-1">
            <span style={{ color: 'var(--canvas-text)' }}>
              Active Queue ({mergedActiveTasks.length})
            </span>
            <span
              className="font-mono tabular-nums font-semibold flex items-center gap-1.5"
              style={{ color: 'var(--canvas-text-muted)' }}
            >
              <span
                className="w-2 h-2 rounded-full animate-pulse"
                style={{ backgroundColor: 'var(--accent)' }}
              />
              <span>Max 2 at a time</span>
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {mergedActiveTasks.map((task) => (
              <ActiveDownloadCard
                key={task.task_id}
                task={task}
                onStatusChange={loadHistory}
              />
            ))}
          </div>
        </div>
      )}

      {/* Empty State */}
      {mergedActiveTasks.length === 0 && pastTasks.length === 0 && (
        <div className="flex flex-col items-center justify-center p-9 text-center surface-card gap-3.5">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center"
            style={{
              backgroundColor: 'var(--bg-surface-muted)',
              color: 'var(--accent-text)',
            }}
          >
            <CheckCircle size={26} />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-display font-extrabold text-base" style={{ color: 'var(--text-primary)' }}>
              No active transfers
            </h3>
            <p className="text-xs max-w-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Paste one or more video links on the Home tab to start downloading. Completed files appear in your Library or Private Vault.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToHome}
            className="mt-1 px-5 py-3 font-bold text-xs flex items-center gap-2 spring-press theme-btn-primary"
          >
            <Sparkles size={14} />
            <span>Add Links</span>
            <ArrowRight size={13} />
          </button>
        </div>
      )}

      {/* Transfer History List */}
      {pastTasks.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="font-display text-sm font-extrabold" style={{ color: 'var(--canvas-text)' }}>
              Transfer History
            </h3>
            <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--canvas-text-muted)' }}>
              {pastTasks.length} recent
            </span>
          </div>

          {retryError && (
            <div className="p-3 surface-error text-xs flex items-center gap-2 font-semibold">
              <AlertCircle size={14} />
              <span>{retryError}</span>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {pastTasks.map((task) => {
              const isDone = task.status === 'finished' && task.file_id;
              const isFailed = task.status === 'error' || task.status === 'cancelled';
              const sizeBytes = task.total_bytes || task.downloaded_bytes || 0;
              const displayTitle = task.in_vault
                ? 'Private Vault item'
                : task.title || 'Media Download';

              return (
                <div
                  key={task.task_id}
                  className="surface-card p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                      style={{
                        backgroundColor: task.in_vault
                          ? 'var(--accent-vault-soft)'
                          : isDone
                          ? 'var(--accent-soft)'
                          : isFailed
                          ? 'rgba(244, 63, 94, 0.14)'
                          : 'var(--bg-surface-muted)',
                        color: task.in_vault
                          ? 'var(--accent-vault-text)'
                          : isDone
                          ? 'var(--accent-text)'
                          : isFailed
                          ? '#E11D48'
                          : 'var(--text-muted)',
                      }}
                    >
                      {task.in_vault ? (
                        <Lock size={17} />
                      ) : isDone ? (
                        <CheckCircle size={18} />
                      ) : (
                        <AlertCircle size={18} />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                          {displayTitle}
                        </h4>
                        {task.is_audio && (
                          <span
                            className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded flex-shrink-0"
                            style={{
                              backgroundColor: 'var(--bg-surface-muted)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            MP3
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        <span className="uppercase font-bold">{task.status}</span>
                        {sizeBytes > 0 && <span>{formatBytes(sizeBytes)}</span>}
                        {task.in_vault && <span>Vault</span>}
                      </div>
                      {task.status === 'error' && task.error_message && (
                        <p className="text-xs mt-1 leading-snug break-words" style={{ color: 'var(--error-text)' }}>
                          {task.error_message}
                        </p>
                      )}
                    </div>
                  </div>

                  {isDone && !task.in_vault ? (
                    <a
                      href={`/api/files/${task.file_id}/download`}
                      download={task.filename}
                      className="px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 flex-shrink-0 spring-press"
                      style={{
                        backgroundColor: 'var(--bg-surface-muted)',
                        color: 'var(--accent-text)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <ArrowDownCircle size={14} />
                      <span>Save</span>
                    </a>
                  ) : isFailed ? (
                    <button
                      type="button"
                      onClick={() => handleRetry(task)}
                      disabled={retryingId === task.task_id}
                      className="px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 flex-shrink-0 spring-press theme-btn-primary"
                    >
                      {retryingId === task.task_id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <RotateCw size={13} />
                      )}
                      <span>Retry</span>
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick link to completed media */}
      <div className="p-4 surface-card flex items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-extrabold" style={{ color: 'var(--text-primary)' }}>
            Saved Library
          </span>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Search, play, or export your saved files
          </span>
        </div>
        <button
          type="button"
          onClick={onGoToFiles}
          className="px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 spring-press flex-shrink-0"
          style={{
            backgroundColor: 'var(--bg-surface-muted)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border-color)',
          }}
        >
          <Folder size={14} style={{ color: 'var(--accent-text)' }} />
          <span>View Library</span>
        </button>
      </div>
    </div>
  );
}

export default DownloadsView;
