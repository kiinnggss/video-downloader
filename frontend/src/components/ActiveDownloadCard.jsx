import React, { useState } from 'react';
import { Pause, Play, X, Loader2, AlertCircle, Clock, ArrowDownCircle, Lock } from 'lucide-react';
import { apiClient } from '../api/client';
import { formatEta, formatBytes } from '../utils/preferences';

export function ActiveDownloadCard({ task, onStatusChange }) {
  const [loadingAction, setLoadingAction] = useState(false);
  const [actionError, setActionError] = useState('');

  if (!task || task.status === 'finished') return null;

  const isPaused = task.status === 'paused';
  const isQueued = task.status === 'queued';
  const isCancelled = task.status === 'cancelled';
  const displayTitle = task.in_vault
    ? 'Private Vault item'
    : task.title || (isQueued ? 'Waiting in queue...' : 'Downloading...');
  const downloadedLabel = formatBytes(task.downloaded_bytes || 0);
  const totalLabel = task.total_bytes && task.total_bytes > 0 ? formatBytes(task.total_bytes) : null;
  const etaLabel = !isPaused && !isQueued ? formatEta(task.eta_seconds) : '';
  const pct = Math.min(100, Math.max(0, Number(task.progress) || 0));

  const handleTogglePause = async () => {
    if (loadingAction || !task.task_id || isQueued) return;
    setLoadingAction(true);
    setActionError('');
    try {
      if (isPaused) {
        await apiClient.resumeDownload(task.task_id);
      } else {
        await apiClient.pauseDownload(task.task_id);
      }
      if (onStatusChange) onStatusChange();
    } catch (err) {
      setActionError(err.message || 'Action failed');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleCancel = async () => {
    if (loadingAction || !task.task_id) return;
    setLoadingAction(true);
    setActionError('');
    try {
      await apiClient.cancelDownload(task.task_id);
      if (onStatusChange) onStatusChange();
    } catch (err) {
      setActionError(err.message || 'Cancellation failed');
    } finally {
      setLoadingAction(false);
    }
  };

  if (isCancelled) {
    return (
      <div className="surface-error p-4 animate-fade-in flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--error-text)' }}
          >
            <X size={18} />
          </div>
          <div className="min-w-0">
            <h4 className="font-bold text-sm" style={{ color: 'var(--error-text)' }}>
              Transfer Cancelled
            </h4>
            <span className="text-xs font-mono truncate block" style={{ color: 'var(--text-muted)' }}>
              {displayTitle}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="surface-card-active p-4 animate-fade-in flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <div
          className="relative w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{
            backgroundColor: task.in_vault || isPaused ? 'var(--accent-vault-soft)' : 'var(--accent-soft)',
            color: task.in_vault || isPaused ? 'var(--accent-vault-text)' : 'var(--accent-text)',
          }}
        >
          {task.in_vault ? (
            <Lock size={19} className="relative z-10" />
          ) : (
            <ArrowDownCircle size={20} className="relative z-10" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h4 className="font-bold text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                {displayTitle}
              </h4>
              {task.in_vault && (
                <span
                  className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded flex-shrink-0"
                  style={{
                    backgroundColor: 'var(--accent-vault-soft)',
                    color: 'var(--accent-vault-text)',
                  }}
                >
                  VAULT
                </span>
              )}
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

            <div className="flex items-center gap-1.5 flex-shrink-0">
              {!isQueued && (
                <button
                  type="button"
                  onClick={handleTogglePause}
                  disabled={loadingAction}
                  className="w-10 h-10 rounded-xl flex items-center justify-center transition-all spring-press"
                  style={{
                    backgroundColor: isPaused ? 'var(--accent-vault)' : 'var(--accent)',
                    color: isPaused ? '#FFFFFF' : 'var(--text-on-accent)',
                    border: '1px solid var(--border-color)',
                  }}
                  title={isPaused ? 'Resume transfer' : 'Pause transfer'}
                  aria-label={isPaused ? 'Resume transfer' : 'Pause transfer'}
                >
                  {loadingAction ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : isPaused ? (
                    <Play size={15} strokeWidth={2.5} />
                  ) : (
                    <Pause size={15} strokeWidth={2.5} />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleCancel}
                disabled={loadingAction}
                className="w-10 h-10 rounded-xl flex items-center justify-center transition-colors spring-press"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border-color)',
                }}
                title="Cancel download"
                aria-label="Cancel download"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <div
            role="progressbar"
            aria-valuenow={Math.round(pct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Download progress for ${displayTitle}`}
            className="w-full h-2 rounded-full overflow-hidden mt-2.5"
            style={{ backgroundColor: 'var(--bg-surface-muted)' }}
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${isQueued ? 8 : Math.max(3, pct)}%`,
                backgroundColor: isPaused || task.in_vault ? 'var(--accent-vault)' : 'var(--accent)',
                opacity: isQueued ? 0.45 : 1,
              }}
            />
          </div>

          <div
            className="flex items-center justify-between text-[11px] font-mono tabular-nums pt-1.5 gap-2"
            style={{ color: 'var(--text-muted)' }}
          >
            <span
              className="font-bold truncate"
              style={{
                color: isPaused
                  ? 'var(--accent-vault-text)'
                  : isQueued
                  ? 'var(--text-muted)'
                  : 'var(--accent-text)',
              }}
            >
              {isPaused ? 'Paused' : isQueued ? 'Queued' : task.speed || 'Starting...'}
            </span>

            <div className="flex items-center gap-2 flex-shrink-0">
              {etaLabel ? (
                <span className="flex items-center gap-1">
                  <Clock size={10} />
                  <span>{etaLabel}</span>
                </span>
              ) : null}
              <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                {isQueued
                  ? 'Waiting'
                  : `${pct}%${totalLabel ? ` of ${totalLabel}` : ` (${downloadedLabel})`}`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="flex items-center gap-1.5 text-xs surface-error p-2.5 rounded-xl font-medium">
          <AlertCircle size={13} />
          <span>{actionError}</span>
        </div>
      )}
    </div>
  );
}

export default ActiveDownloadCard;
