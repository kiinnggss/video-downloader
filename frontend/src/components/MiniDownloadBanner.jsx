import React, { useState } from 'react';
import { Pause, Play, X, ArrowDownCircle, Loader2, Lock } from 'lucide-react';
import { apiClient } from '../api/client';

export function MiniDownloadBanner({ tasks = [], onOpenDownloads }) {
  const [loading, setLoading] = useState(false);

  if (!Array.isArray(tasks) || tasks.length === 0) {
    return null;
  }

  const singleTask = tasks.length === 1 ? tasks[0] : null;
  const isPaused = singleTask?.status === 'paused';
  const isQueued = singleTask?.status === 'queued';

  const avgProgress = Math.round(
    tasks.reduce((sum, t) => sum + (Number(t.progress) || 0), 0) / tasks.length
  );

  const label = singleTask
    ? singleTask.in_vault
      ? 'Private Vault item'
      : singleTask.title || (isQueued ? 'Queued download...' : 'Downloading...')
    : `Downloading ${tasks.length} items`;

  const handleTogglePause = async (e) => {
    e.stopPropagation();
    if (loading || !singleTask?.task_id || isQueued) return;
    setLoading(true);
    try {
      if (isPaused) {
        await apiClient.resumeDownload(singleTask.task_id);
      } else {
        await apiClient.pauseDownload(singleTask.task_id);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async (e) => {
    e.stopPropagation();
    if (loading || !singleTask?.task_id) return;
    setLoading(true);
    try {
      await apiClient.cancelDownload(singleTask.task_id);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-24 left-4 right-4 z-30 flex justify-center pointer-events-none">
      <div className="w-full max-w-md surface-card-active rounded-2xl p-2 px-3 flex items-center justify-between gap-2.5 pointer-events-auto animate-fade-in">
        <button
          type="button"
          onClick={onOpenDownloads}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-1 spring-press"
          title="Open Transfers queue"
        >
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{
              backgroundColor:
                singleTask?.in_vault || isPaused ? 'var(--accent-vault-soft)' : 'var(--accent-soft)',
              color:
                singleTask?.in_vault || isPaused ? 'var(--accent-vault-text)' : 'var(--accent-text)',
            }}
          >
            {singleTask?.in_vault ? (
              <Lock size={15} />
            ) : (
              <ArrowDownCircle size={16} className={isPaused || isQueued ? '' : 'animate-pulse'} />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                {label}
              </span>
              <span
                className="text-[11px] font-mono tabular-nums font-black flex-shrink-0"
                style={{ color: isPaused ? 'var(--accent-vault-text)' : 'var(--accent-text)' }}
              >
                {avgProgress}%
              </span>
            </div>

            <div
              className="w-full h-1.5 rounded-full overflow-hidden mt-1.5"
              style={{ backgroundColor: 'var(--bg-surface-muted)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.max(4, avgProgress)}%`,
                  backgroundColor: isPaused ? 'var(--accent-vault)' : 'var(--accent)',
                }}
              />
            </div>
          </div>
        </button>

        {singleTask && (
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {!isQueued && (
              <button
                type="button"
                onClick={handleTogglePause}
                disabled={loading}
                className="w-9 h-9 rounded-xl flex items-center justify-center transition-all spring-press"
                style={{
                  backgroundColor: isPaused ? 'var(--accent-vault)' : 'var(--accent)',
                  color: isPaused ? '#FFFFFF' : 'var(--text-on-accent)',
                }}
                title={isPaused ? 'Resume' : 'Pause'}
                aria-label={isPaused ? 'Resume download' : 'Pause download'}
              >
                {loading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : isPaused ? (
                  <Play size={14} strokeWidth={2.5} />
                ) : (
                  <Pause size={14} strokeWidth={2.5} />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleCancel}
              disabled={loading}
              className="w-9 h-9 rounded-xl flex items-center justify-center transition-all spring-press"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                color: 'var(--text-secondary)',
              }}
              title="Cancel"
              aria-label="Cancel download"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default MiniDownloadBanner;
