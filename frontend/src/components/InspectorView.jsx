import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  X,
  Download,
  Loader2,
  Sparkles,
  Clipboard,
  Play,
  Link2,
  Film,
  Music,
  Zap,
  ChevronRight,
  Clock,
  Lock,
  Check,
  Layers,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { FormatPickerModal } from './FormatPickerModal';
import { MediaPlayerModal } from './MediaPlayerModal';
import {
  loadPreferences,
  savePreferences,
  formatDuration,
  formatBytes,
  extractUrlsFromText,
} from '../utils/preferences';

const RECENT_URLS_KEY = 'crystal_recent_urls';

function loadRecentUrls() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_URLS_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecentUrl(urlStr, title) {
  if (typeof window === 'undefined' || !urlStr) return [];
  try {
    const existing = loadRecentUrls().filter((item) => item.url !== urlStr);
    const next = [{ url: urlStr, title: title || urlStr }, ...existing].slice(0, 6);
    localStorage.setItem(RECENT_URLS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

function clearRecentUrlsStorage() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(RECENT_URLS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function InspectorView({
  sharedUrl = '',
  onConsumeSharedUrl,
  onNavigate,
  onOpenCookieModal,
}) {
  const [rawInput, setRawInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [inspectData, setInspectData] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [queueing, setQueueing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pasteHint, setPasteHint] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [recentFiles, setRecentFiles] = useState([]);
  const [recentUrls, setRecentUrls] = useState(() => loadRecentUrls());
  const [previewMedia, setPreviewMedia] = useState(null);
  const [prefs, setPrefs] = useState(() => loadPreferences());
  const urlInputRef = useRef(null);

  useEffect(() => {
    const onPrefsChanged = (e) => {
      if (e?.detail) setPrefs(e.detail);
      else setPrefs(loadPreferences());
    };
    window.addEventListener('crystal:prefs-changed', onPrefsChanged);
    return () => window.removeEventListener('crystal:prefs-changed', onPrefsChanged);
  }, []);

  const updatePref = (patch) => {
    const next = savePreferences({ ...prefs, ...patch });
    setPrefs(next);
  };

  const detectedUrls = useMemo(() => extractUrlsFromText(rawInput), [rawInput]);
  const isBatchMode = detectedUrls.length > 1;
  const hasInput = Boolean(rawInput.trim());

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return undefined;
    const t = setTimeout(() => setToastMsg(''), 4000);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const runInspect = useCallback(
    async (targetUrl) => {
      const trimmed = String(targetUrl || '').trim();
      if (!trimmed) return;
      setLoading(true);
      setErrorMsg('');
      setPasteHint('');
      setInspectData(null);
      try {
        const data = await apiClient.inspect(trimmed);
        setInspectData(data);
        if (!loadPreferences().alwaysVault) {
          setRecentUrls(saveRecentUrl(trimmed, data?.title));
        }
      } catch (err) {
        setErrorMsg(err.message || 'Could not inspect this link');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    apiClient
      .getFiles('all')
      .then((list) => {
        if (Array.isArray(list)) {
          setRecentFiles(list.slice(-5).reverse());
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (sharedUrl) {
      setRawInput(sharedUrl);
      runInspect(sharedUrl);
      if (onConsumeSharedUrl) onConsumeSharedUrl();
    }
  }, [sharedUrl, runInspect, onConsumeSharedUrl]);

  const handleQueueBatchOrDirect = async (urlsToQueue) => {
    if (!urlsToQueue.length || queueing) return;
    setQueueing(true);
    setErrorMsg('');
    setPasteHint('');
    try {
      const isAudio = prefs.defaultMode === 'audio';
      const inVault = Boolean(prefs.alwaysVault);

      if (urlsToQueue.length === 1) {
        await apiClient.startDownload({
          url: urlsToQueue[0],
          format_id: 'best',
          is_audio: isAudio,
          in_vault: inVault,
        });
        showToast(
          inVault
            ? 'Added to queue (Private Vault)'
            : isAudio
            ? 'Added MP3 to queue'
            : 'Added video to queue'
        );
      } else {
        const res = await apiClient.startBatchDownloads({
          urls: urlsToQueue,
          format_id: 'best',
          is_audio: isAudio,
          in_vault: inVault,
        });
        showToast(
          `Queued ${res.count || urlsToQueue.length} downloads${inVault ? ' for Private Vault' : ''}`
        );
      }

      setRawInput('');
      setInspectData(null);
      urlInputRef.current?.focus();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to queue downloads');
    } finally {
      setQueueing(false);
    }
  };

  const handleFormSubmit = async (e) => {
    e?.preventDefault();
    if (!hasInput) return;
    if (isBatchMode) {
      await handleQueueBatchOrDirect(detectedUrls);
      return;
    }
    const target = detectedUrls[0] || rawInput.trim();
    await runInspect(target);
  };

  const handlePaste = async () => {
    setPasteHint('');
    try {
      if (navigator?.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        const trimmed = (text || '').trim();
        if (trimmed) {
          setRawInput(trimmed);
          const urls = extractUrlsFromText(trimmed);
          if (urls.length === 1) {
            await runInspect(urls[0]);
          } else if (urls.length > 1) {
            setPasteHint(`${urls.length} links detected. Tap Queue ${urls.length} Downloads to start.`);
          }
          return;
        }
        setPasteHint('Clipboard is empty. Copy one or more video links first.');
        urlInputRef.current?.focus();
        return;
      }
      setPasteHint('Clipboard access is unavailable here. Paste manually into the box.');
      urlInputRef.current?.focus();
    } catch {
      setPasteHint('Clipboard permission was blocked. Paste manually with Ctrl+V or long-press.');
      urlInputRef.current?.focus();
    }
  };

  const handleConfirmDownload = async (options) => {
    try {
      await apiClient.startDownload(options);
      showToast(
        options.in_vault
          ? 'Added to queue (Private Vault)'
          : options.is_audio
          ? 'Added MP3 to queue'
          : 'Added to download queue'
      );
      setRawInput('');
      setInspectData(null);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to start download');
    }
  };

  const handleQuickDownloadFromInspect = async () => {
    if (!inspectData || queueing) return;
    setQueueing(true);
    setErrorMsg('');
    try {
      const isAudio = prefs.defaultMode === 'audio';
      const inVault = Boolean(prefs.alwaysVault);
      const bestFormat = isAudio
        ? (inspectData.formats || []).find((f) => f.resolution === 'Audio')
        : (inspectData.formats || []).find((f) => f.resolution !== 'Audio');

      await apiClient.startDownload({
        url: inspectData.url || detectedUrls[0] || rawInput.trim(),
        format_id: bestFormat?.format_id || 'best',
        is_audio: isAudio,
        in_vault: inVault,
      });
      showToast(
        inVault
          ? 'Added to queue (Private Vault)'
          : isAudio
          ? 'Added MP3 to queue'
          : 'Added to download queue'
      );
      setRawInput('');
      setInspectData(null);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to start download');
    } finally {
      setQueueing(false);
    }
  };

  const handleClearRecent = () => {
    clearRecentUrlsStorage();
    setRecentUrls([]);
  };

  return (
    <div className="relative flex flex-col gap-5 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-4 pb-28">
      {/* Compact Hero Header */}
      <section className="relative pt-1 pb-0.5 flex flex-col gap-1.5">
        <h1
          className="font-display font-extrabold uppercase tracking-wide leading-[1.02]"
          style={{
            color: 'var(--canvas-text)',
            fontSize: 'clamp(1.85rem, 4vw, 2.75rem)',
          }}
        >
          Save videos or audio in batches
        </h1>
        <p className="text-sm max-w-[64ch] leading-relaxed" style={{ color: 'var(--canvas-text-muted)' }}>
          Paste one link to inspect formats, or paste a whole list of links to queue them at once.
        </p>
      </section>

      {/* Primary Paste & Queue Card */}
      <form
        onSubmit={handleFormSubmit}
        className="surface-hero p-4 sm:p-5 flex flex-col gap-3"
      >
        <div
          className="flex items-start gap-2.5 p-2.5 pl-3 surface-input transition-all"
          style={{ borderRadius: 'var(--radius-button)' }}
        >
          <Link2 size={16} style={{ color: 'var(--text-muted)' }} className="flex-shrink-0 mt-2" />
          <textarea
            ref={urlInputRef}
            rows={isBatchMode ? Math.min(6, Math.max(3, detectedUrls.length)) : 2}
            value={rawInput}
            onChange={(e) => {
              setRawInput(e.target.value);
              if (pasteHint) setPasteHint('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !isBatchMode) {
                e.preventDefault();
                handleFormSubmit();
              }
            }}
            placeholder="Paste one link or multiple links (one per line)..."
            className="w-full bg-transparent text-sm font-medium focus:outline-none py-1 resize-none leading-relaxed"
            style={{ color: 'var(--text-primary)' }}
          />
          {rawInput ? (
            <button
              type="button"
              onClick={() => {
                setRawInput('');
                setInspectData(null);
                setErrorMsg('');
                setPasteHint('');
              }}
              className="w-9 h-9 rounded-lg flex items-center justify-center transition-colors flex-shrink-0"
              style={{ color: 'var(--text-muted)', backgroundColor: 'var(--bg-surface-muted)' }}
              aria-label="Clear URL input"
            >
              <X size={16} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePaste}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg flex-shrink-0 spring-press"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-color)',
              }}
              title="Paste link(s) from clipboard"
            >
              <Clipboard size={13} style={{ color: 'var(--text-secondary)' }} />
              <span>Paste</span>
            </button>
          )}
        </div>

        {/* Sticky Quick Defaults Row: Format + Vault Destination */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Format Toggle */}
            <div
              className="inline-flex items-center p-0.5 rounded-xl"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                border: '1px solid var(--border-color)',
              }}
              role="group"
              aria-label="Default download format"
            >
              <button
                type="button"
                onClick={() => updatePref({ defaultMode: 'video' })}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all"
                style={
                  prefs.defaultMode === 'video'
                    ? { backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                <Film size={13} />
                <span>Video MP4</span>
              </button>
              <button
                type="button"
                onClick={() => updatePref({ defaultMode: 'audio' })}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all"
                style={
                  prefs.defaultMode === 'audio'
                    ? { backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                <Music size={13} />
                <span>Audio MP3</span>
              </button>
            </div>

            {/* Sticky Vault Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={prefs.alwaysVault}
              onClick={() => updatePref({ alwaysVault: !prefs.alwaysVault })}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all spring-press"
              style={
                prefs.alwaysVault
                  ? {
                      backgroundColor: 'var(--accent-vault-soft)',
                      color: 'var(--accent-vault-text)',
                      border: '1px solid var(--accent-vault)',
                    }
                  : {
                      backgroundColor: 'var(--bg-surface-muted)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-color)',
                    }
              }
            >
              <Lock size={13} />
              <span>{prefs.alwaysVault ? 'Saving to Vault' : 'Save to Vault'}</span>
            </button>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {isBatchMode ? (
              <button
                type="submit"
                disabled={queueing}
                className="w-full sm:w-auto px-5 py-2.5 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 spring-press theme-btn-primary"
                style={
                  prefs.alwaysVault
                    ? { backgroundColor: 'var(--accent-vault)', color: '#FFFFFF' }
                    : undefined
                }
              >
                {queueing ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Layers size={14} />
                )}
                <span>Queue {detectedUrls.length} Downloads</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!hasInput || queueing || loading}
                  onClick={() => handleQueueBatchOrDirect([detectedUrls[0] || rawInput.trim()])}
                  className="flex-1 sm:flex-none px-4 py-2.5 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 spring-press theme-btn-primary"
                  style={
                    prefs.alwaysVault
                      ? { backgroundColor: 'var(--accent-vault)', color: '#FFFFFF' }
                      : undefined
                  }
                >
                  {queueing ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Zap size={14} />
                  )}
                  <span>Quick Queue</span>
                </button>

                <button
                  type="submit"
                  disabled={loading || !hasInput}
                  className="px-4 py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 spring-press rounded-xl"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  {loading ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Checking</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} />
                      <span>Pick Quality</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {pasteHint && (
          <p className="text-xs font-medium" style={{ color: 'var(--text-on-hero-muted)' }}>
            {pasteHint}
          </p>
        )}
      </form>

      {/* Queue Confirmation Toast (stays on Home so user can keep pasting) */}
      {toastMsg && (
        <div
          className="surface-card-active p-3.5 flex items-center justify-between gap-3 animate-fade-in"
          role="status"
        >
          <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--accent-text)' }}>
            <Check size={15} />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.('downloads')}
            className="text-xs font-bold underline underline-offset-4 flex-shrink-0"
            style={{ color: 'var(--text-primary)' }}
          >
            View Transfers
          </button>
        </div>
      )}

      {/* Recent Inspected URLs (hidden in Vault mode, with Clear button) */}
      {!inspectData && !loading && !prefs.alwaysVault && recentUrls.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-0.5">
          <span
            className="flex items-center gap-1 text-xs font-mono flex-shrink-0"
            style={{ color: 'var(--canvas-text-muted)' }}
          >
            <Clock size={12} />
            <span>Recent:</span>
          </span>
          {recentUrls.map((item) => (
            <button
              key={item.url}
              type="button"
              onClick={() => {
                setRawInput(item.url);
                runInspect(item.url);
              }}
              className="px-3 py-1.5 rounded-full text-xs font-medium truncate max-w-[190px] spring-press"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-color)',
              }}
              title={item.url}
            >
              {item.title}
            </button>
          ))}
          <button
            type="button"
            onClick={handleClearRecent}
            className="px-2.5 py-1.5 rounded-full text-xs font-semibold flex-shrink-0 hover:underline"
            style={{ color: 'var(--canvas-text-muted)' }}
          >
            Clear
          </button>
        </div>
      )}

      {/* Error Message */}
      {errorMsg && (
        <div className="p-4 surface-error text-xs text-center flex flex-col items-center gap-2">
          <span className="font-semibold">{errorMsg}</span>
          {(errorMsg.toLowerCase().includes('sign in') ||
            errorMsg.toLowerCase().includes('age') ||
            errorMsg.toLowerCase().includes('restricted') ||
            errorMsg.toLowerCase().includes('private') ||
            errorMsg.toLowerCase().includes('bot') ||
            errorMsg.toLowerCase().includes('cookie') ||
            errorMsg.toLowerCase().includes('429') ||
            errorMsg.toLowerCase().includes('403')) && (
            <button
              type="button"
              onClick={onOpenCookieModal}
              className="text-xs underline underline-offset-4 font-bold"
              style={{ color: 'var(--error-text)' }}
            >
              Open Settings & Cookies
            </button>
          )}
        </div>
      )}

      {/* Skeleton Loading State */}
      {loading && (
        <div className="surface-card p-4 sm:p-5 flex flex-col gap-3 animate-fade-in">
          <div className="w-full aspect-video rounded-xl skeleton-shimmer" />
          <div className="flex items-center justify-between gap-2">
            <div className="h-4 w-24 rounded-lg skeleton-shimmer" />
            <div className="h-4 w-20 rounded-lg skeleton-shimmer" />
          </div>
          <div className="h-5 w-4/5 rounded-lg skeleton-shimmer" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <div className="h-11 rounded-xl skeleton-shimmer" />
            <div className="h-11 rounded-xl skeleton-shimmer" />
          </div>
        </div>
      )}

      {/* Inspected Media Result Card */}
      {inspectData && !loading && (
        <div className="surface-card-active overflow-hidden flex flex-col gap-4 p-4 sm:p-5 animate-fade-in">
          <div
            className="relative w-full aspect-video rounded-xl overflow-hidden bg-black"
            style={{ border: '1px solid var(--border-color)' }}
          >
            {inspectData.thumbnail ? (
              <img
                src={inspectData.thumbnail}
                alt={inspectData.title}
                width={640}
                height={360}
                fetchPriority="high"
                decoding="sync"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-white/60">
                <Film size={32} />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent pointer-events-none" />

            <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/85 text-white text-xs font-mono tabular-nums font-bold">
              {formatDuration(inspectData.duration)}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-xs font-mono px-2.5 py-0.5 rounded-md font-medium truncate"
                style={{
                  backgroundColor: 'var(--bg-surface-muted)',
                  color: 'var(--text-secondary)',
                }}
              >
                {inspectData.author || 'Direct video'}
              </span>
              <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {(inspectData.formats || []).length} formats
              </span>
            </div>
            <h2 className="font-display font-bold text-2xl tracking-wide line-clamp-2 leading-tight">
              {inspectData.title}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleQuickDownloadFromInspect}
              disabled={queueing}
              className="py-3 px-4 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 spring-press theme-btn-primary"
              style={
                prefs.alwaysVault
                  ? { backgroundColor: 'var(--accent-vault)', color: '#FFFFFF' }
                  : undefined
              }
            >
              {queueing ? (
                <Loader2 size={14} className="animate-spin" />
              ) : prefs.alwaysVault ? (
                <Lock size={14} strokeWidth={2.4} />
              ) : (
                <Zap size={14} strokeWidth={2.4} />
              )}
              <span>
                {prefs.alwaysVault
                  ? prefs.defaultMode === 'audio'
                    ? 'Save MP3 to Vault'
                    : 'Save Best MP4 to Vault'
                  : prefs.defaultMode === 'audio'
                  ? 'Download Best MP3'
                  : 'Download Best MP4'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="py-3 px-4 text-xs font-semibold flex items-center justify-center gap-1.5 spring-press"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                color: 'var(--text-primary)',
                borderRadius: 'var(--radius-button)',
                border: '1px solid var(--border-color)',
              }}
            >
              <Download size={14} />
              <span>Choose Format & Quality</span>
            </button>
          </div>
        </div>
      )}

      {/* Recent Downloads Strip */}
      {!inspectData && !loading && recentFiles.length > 0 && (
        <section className="flex flex-col gap-3">
          <div
            className="flex items-center justify-between px-0.5 border-b pb-2"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <h2
              className="font-display text-lg font-bold uppercase tracking-wider"
              style={{ color: 'var(--canvas-text)' }}
            >
              Recent Downloads
            </h2>
            <button
              type="button"
              onClick={() => onNavigate?.('files')}
              className="text-xs font-mono font-semibold flex items-center gap-0.5 spring-press py-1"
              style={{ color: 'var(--canvas-text-muted)' }}
            >
              <span>See All</span>
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {recentFiles.map((file) => (
              <div
                key={file.file_id}
                className="surface-card p-3 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => setPreviewMedia(file)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left spring-press"
                >
                  <div className="w-14 h-10 rounded-lg bg-black overflow-hidden relative flex items-center justify-center flex-shrink-0">
                    {file.thumbnail ? (
                      <img
                        src={file.thumbnail}
                        alt={file.title}
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    ) : file.category === 'music' ? (
                      <Music size={15} className="text-white" />
                    ) : (
                      <Film size={15} className="text-white" />
                    )}
                    <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                      <Play size={11} fill="white" className="text-white" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {file.title}
                    </p>
                    <p className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {formatBytes(file.filesize)}
                    </p>
                  </div>
                </button>

                <a
                  href={`/api/files/${file.file_id}/download`}
                  download={file.filename}
                  className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 spring-press"
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border-color)',
                  }}
                  title="Save to device"
                  aria-label={`Save ${file.title} to device`}
                >
                  <Download size={15} />
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Format Modal */}
      <FormatPickerModal
        inspectData={inspectData}
        isOpen={isModalOpen}
        defaultInVault={prefs.alwaysVault}
        defaultAudio={prefs.defaultMode === 'audio'}
        onClose={() => setIsModalOpen(false)}
        onConfirm={handleConfirmDownload}
      />

      {/* Inline Media Player */}
      <MediaPlayerModal
        media={previewMedia}
        isOpen={Boolean(previewMedia)}
        onClose={() => setPreviewMedia(null)}
      />
    </div>
  );
}

export default InspectorView;
